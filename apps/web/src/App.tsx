import { useEffect, useMemo, useState } from "react";
import { initialTheme, initialView, readShared, type View } from "./start.js";
import {
  loadLiveSnapshot,
  loadRecordedSnapshot,
  type DataMode,
  type MarketSnapshot,
} from "./data/source.js";
import { inputFromReport } from "./model/share.js";
import { BoardView } from "./components/BoardView.js";
import { CheckView } from "./components/CheckView.js";
import { Notices } from "./components/Notices.js";
import { RulesView } from "./components/RulesView.js";
import { VerifyView } from "./components/VerifyView.js";
import { TopBar, type Theme } from "./components/TopBar.js";

const INTRO: Record<View, { title: string; text: string }> = {
  check: {
    title: "A liquidation price says where a position breaks. Preflyt says when it can.",
    text: "Phoenix's stock perps trade all weekend, but the stocks do not. Until the market reopens, Phoenix holds each price inside fixed bounds: a liquidation price outside them cannot be reached while closed, and at the reopen the price can jump straight past it. Preflyt applies those rules and Phoenix's own history to your position.",
  },
  markets: {
    title: "Every Phoenix stock perp, while Wall Street is closed",
    text: "Where each stock's price on Phoenix sits inside its closed-market bounds right now, and how close Phoenix's weekend price has come to the real reopen in the past.",
  },
  rules: {
    title: "Do Phoenix's closed-market rules match its live data?",
    text: "Preflyt checks Phoenix's documented bounds against the bounds it publishes, and its holiday calendar against the exchange's. Anything that differs changes when a position can be liquidated.",
  },
  verify: {
    title: "Check it yourself, on Solana",
    text: "Phoenix's trader accounts are public Solana accounts, so anyone can count what is at risk across the exchange and test Preflyt's numbers against Phoenix's. Here is what comes from the chain, what does not, and how to repeat every number.",
  },
};

const VIEWS: readonly { id: View; label: string }[] = [
  { id: "check", label: "Check a position" },
  { id: "markets", label: "All markets" },
  { id: "rules", label: "Phoenix rule check" },
  { id: "verify", label: "Check it yourself" },
];

/** Opens this page inside Solflare's in-app browser on a phone (docs.solflare.com, browse deeplink). */
function solflareLink(): string {
  const page = encodeURIComponent(location.origin + location.pathname);
  return `https://solflare.com/ul/v1/browse/${page}?ref=${page}`;
}

export function App() {
  const shared = useMemo(readShared, []);
  const sharedInput = shared && "report" in shared ? inputFromReport(shared.report) : null;

  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [view, setView] = useState<View>(() => (sharedInput ? "check" : initialView()));
  // ?data=recorded opens the offline recording directly, e.g. for a demo without network.
  const [mode, setMode] = useState<DataMode>(() =>
    new URLSearchParams(location.search).get("data") === "recorded" ? "RECORDED" : "LIVE",
  );
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [liveFailed, setLiveFailed] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [symbol, setSymbol] = useState(
    shared && "report" in shared ? shared.report.symbol : "NVDA",
  );

  useEffect(() => {
    document.documentElement.dataset["theme"] = theme;
    localStorage.setItem("preflyt-theme", theme);
  }, [theme]);

  useEffect(() => {
    let current = true;
    (mode === "LIVE" ? loadLiveSnapshot() : loadRecordedSnapshot()).then(
      (s) => current && setSnapshot(s),
      () => {
        // Never fall back silently: the banner says live data failed.
        if (!current) return;
        setLiveFailed(true);
        setMode("RECORDED");
      },
    );
    return () => {
      current = false;
    };
  }, [mode]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  function show(next: View) {
    setView(next);
    const url = new URL(location.href);
    if (next === "check") url.searchParams.delete("view");
    else url.searchParams.set("view", next);
    history.replaceState(null, "", url);
  }

  function openCheck(next: string) {
    setSymbol(next);
    show("check");
    scrollTo({ top: 0 });
  }

  // Recorded data is shown as of its recording, so a weekend band is never mixed with today's session.
  const at = snapshot?.mode === "RECORDED" ? new Date(snapshot.retrievedAt) : now;

  return (
    <div className="page">
      <TopBar
        mode={mode}
        onMode={(m) => {
          setLiveFailed(false);
          setMode(m);
        }}
        theme={theme}
        onTheme={setTheme}
        retrievedAt={snapshot?.mode === "LIVE" ? snapshot.retrievedAt : null}
      />

      <Notices liveFailed={liveFailed} snapshot={snapshot} mode={mode} shared={shared} />

      <nav className="seg views" aria-label="Views">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => show(v.id)}>
            {v.label}
          </button>
        ))}
      </nav>

      <section className="intro">
        <h1>{INTRO[view].title}</h1>
        <p>{INTRO[view].text}</p>
      </section>

      {!snapshot ? (
        <div className="card">Loading Phoenix markets…</div>
      ) : view === "check" ? (
        <CheckView
          snapshot={snapshot}
          at={at}
          symbol={symbol}
          onSymbol={setSymbol}
          sharedInput={sharedInput}
        />
      ) : (
        <div className="stack">
          {view === "markets" ? (
            <BoardView snapshot={snapshot} at={at} onOpen={openCheck} />
          ) : view === "rules" ? (
            <RulesView snapshot={snapshot} at={at} onOpen={openCheck} />
          ) : (
            <VerifyView snapshot={snapshot} symbol={symbol} />
          )}
        </div>
      )}

      <footer className="footer">
        <span>
          Read-only: Preflyt reads Phoenix&apos;s public API and never connects a wallet, signs or
          trades. Not financial advice; rules and past counts, not forecasts.
        </span>
        <span className="footer-links">
          <a href={solflareLink()} rel="noreferrer">
            Open in Solflare
          </a>
          <a href="https://github.com/Krit-Jain/Preflyt" rel="noreferrer">
            Source on GitHub
          </a>
        </span>
      </footer>
    </div>
  );
}
