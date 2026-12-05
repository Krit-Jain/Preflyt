import { useEffect, useMemo, useState } from "react";
import {
  toSessionCalendar,
  type AccountPosition,
  type VenueAccount,
  type VenuePosition,
} from "@preflyt/adapters";
import { Dec } from "@preflyt/engine";
import { DEFAULT_DRAFT, initialTheme, readShared } from "./start.js";
import {
  calendarIdOf,
  loadLiveSnapshot,
  loadRecordedSnapshot,
  type DataMode,
  type MarketSnapshot,
} from "./data/source.js";
import { stopReach } from "./model/account.js";
import { buildCheck, type PositionDraft } from "./model/check.js";
import { buildChecklist } from "./model/checklist.js";
import { historyFor } from "./model/history.js";
import { marketSummary } from "./model/market.js";
import { inputFromReport, plain, reportFor } from "./model/share.js";
import { upcomingClosures } from "./model/timeline.js";
import { AccountPanel } from "./components/AccountPanel.js";
import { History } from "./components/History.js";
import { MarketPicker } from "./components/MarketPicker.js";
import { Notices } from "./components/Notices.js";
import { PositionForm } from "./components/PositionForm.js";
import { PriceExplorer } from "./components/PriceExplorer.js";
import { SessionClock } from "./components/SessionClock.js";
import { ShareButton } from "./components/ShareButton.js";
import { Timeline } from "./components/Timeline.js";
import { TopBar, type Theme } from "./components/TopBar.js";
import { useClosureDataset } from "./components/useClosureDataset.js";
import { Verdict } from "./components/Verdict.js";
import { WalletLookup } from "./components/WalletLookup.js";

export function App() {
  const shared = useMemo(readShared, []);
  const sharedInput = shared && "report" in shared ? inputFromReport(shared.report) : null;

  const [theme, setTheme] = useState<Theme>(initialTheme);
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
  const [tab, setTab] = useState<"manual" | "wallet">(sharedInput?.kind ?? "manual");
  const [draft, setDraft] = useState<PositionDraft>(
    sharedInput?.kind === "manual" ? sharedInput.draft : DEFAULT_DRAFT,
  );
  const [walletPosition, setWalletPosition] = useState<VenuePosition | AccountPosition | null>(
    sharedInput?.kind === "wallet" ? sharedInput.position : null,
  );
  const [account, setAccount] = useState<{
    readonly value: VenueAccount;
    readonly synthetic: boolean;
  } | null>(null);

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

  // Recorded data is shown as of its recording, so a weekend band is never mixed with today's session.
  const at = snapshot?.mode === "RECORDED" ? new Date(snapshot.retrievedAt) : now;
  const summary = snapshot ? marketSummary(snapshot, symbol, at) : null;
  const dataset = useClosureDataset(symbol);

  useEffect(() => {
    if (summary && draft.entryPriceUsd === "")
      setDraft((d) => ({ ...d, entryPriceUsd: plain(summary.referenceUsd, 2) }));
  }, [summary, draft.entryPriceUsd]);

  const input =
    tab === "wallet"
      ? walletPosition && walletPosition.symbol === symbol
        ? ({
            kind: "wallet",
            position: walletPosition,
            synthetic: account?.synthetic ?? false,
          } as const)
        : null
      : ({ kind: "manual", draft } as const);
  const outcome = snapshot && input ? buildCheck(snapshot, symbol, input, at) : null;
  const result = outcome?.ok ? outcome.result : null;
  const view = snapshot?.markets.find((m) => m.symbol === symbol);
  const rawCalendar = view && snapshot?.calendars.get(calendarIdOf(view));
  const calendar = rawCalendar ? toSessionCalendar(rawCalendar) : null;

  const distance = result?.verdict.closure.adverseDistanceFraction ?? null;
  const history =
    result &&
    distance &&
    distance.gt(0) &&
    dataset &&
    dataset !== "loading" &&
    dataset.closures.length > 0
      ? historyFor(dataset, result.position.side, distance)
      : null;
  const closure = calendar ? upcomingClosures(calendar, at, 7)[0] : undefined;
  const stopUsd =
    tab === "wallet" && walletPosition && "stopLossPriceUsd" in walletPosition
      ? walletPosition.stopLossPriceUsd
      : null;
  const stop =
    result && summary && stopUsd
      ? {
          priceUsd: new Dec(stopUsd),
          reach: stopReach(result.position.side, new Dec(stopUsd), summary),
        }
      : null;
  const items =
    result && closure
      ? buildChecklist({ result, history: history?.count ?? null, closure, at, stop })
      : [];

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

      <section className="intro">
        <h1>Can this position be liquidated while the market is closed?</h1>
        <p>
          Phoenix&apos;s stock perps trade all weekend, but the stocks do not. Preflyt applies
          Phoenix&apos;s closed-market rules and its own price history to your position: when it can
          be liquidated, how, and how past weekends treated positions like it.
        </p>
      </section>

      {!snapshot ? (
        <div className="card">Loading Phoenix markets…</div>
      ) : (
        <>
          {summary && calendar && (
            <SessionClock calendar={calendar} summary={summary} at={at} mode={snapshot.mode} />
          )}
          <div className="workspace" style={{ marginTop: 20 }}>
            <aside>
              <MarketPicker
                markets={snapshot.markets}
                symbol={symbol}
                onSymbol={(s) => {
                  setSymbol(s);
                  setDraft((d) => ({ ...d, entryPriceUsd: "" }));
                }}
                summary={summary}
                mode={snapshot.mode}
              />
              <section className="card" aria-labelledby="position-title">
                <p className="eyebrow" id="position-title">
                  <b>02</b> Position
                </p>
                <div
                  className="seg block"
                  role="group"
                  aria-label="How to enter a position"
                  style={{ marginBottom: 16 }}
                >
                  <button
                    type="button"
                    aria-pressed={tab === "manual"}
                    onClick={() => setTab("manual")}
                  >
                    Enter one
                  </button>
                  <button
                    type="button"
                    aria-pressed={tab === "wallet"}
                    onClick={() => setTab("wallet")}
                  >
                    From a wallet
                  </button>
                </div>
                {tab === "manual" ? (
                  <PositionForm
                    draft={draft}
                    onDraft={setDraft}
                    errors={outcome && !outcome.ok ? outcome.errors : {}}
                    summary={summary}
                  />
                ) : (
                  <WalletLookup
                    mode={snapshot.mode}
                    equitySymbols={new Set(snapshot.markets.map((m) => m.symbol))}
                    onAccount={(a, synthetic) => {
                      setAccount(a ? { value: a, synthetic } : null);
                      const first = a?.positions.find((p) =>
                        snapshot.markets.some((m) => m.symbol === p.symbol),
                      );
                      if (first) {
                        setWalletPosition(first);
                        setSymbol(first.symbol);
                      }
                    }}
                  />
                )}
                {result && !(tab === "wallet" && account?.synthetic) && (
                  <div
                    style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--rule)" }}
                  >
                    <ShareButton
                      report={reportFor(symbol, result, snapshot.mode, snapshot.retrievedAt)}
                    />
                  </div>
                )}
              </section>
            </aside>

            <main>
              {tab === "wallet" && account && (
                <AccountPanel
                  account={account.value}
                  source={account.synthetic ? "SYNTHETIC" : "LIVE"}
                  snapshot={snapshot}
                  at={at}
                  selected={
                    walletPosition && "stopLossPriceUsd" in walletPosition ? walletPosition : null
                  }
                  onPick={(p) => {
                    setWalletPosition(p);
                    setSymbol(p.symbol);
                  }}
                />
              )}
              {result ? (
                <Verdict result={result} items={items} />
              ) : (
                <section className="card">
                  <p className="eyebrow">
                    <b>03</b> Pre-flight check
                  </p>
                  <p className="muted" style={{ margin: 0 }}>
                    {outcome && !outcome.ok && outcome.errors.market
                      ? outcome.errors.market
                      : tab === "wallet"
                        ? "Look up a wallet to check its stock perp positions."
                        : "Enter a position to run the check."}
                  </p>
                </section>
              )}
              {result && summary && <PriceExplorer result={result} summary={summary} />}
              {summary && (
                <History
                  summary={summary}
                  side={result?.position.side ?? draft.side}
                  dataset={dataset}
                  view={history}
                  currentLeverage={tab === "manual" ? Number(draft.leverage) : null}
                  onUseLeverage={
                    tab === "manual"
                      ? (l) => setDraft((d) => ({ ...d, leverage: String(l) }))
                      : undefined
                  }
                />
              )}
              {calendar && <Timeline calendar={calendar} now={at} mode={snapshot.mode} />}
            </main>
          </div>
        </>
      )}

      <footer className="footer">
        <span>
          Read-only: Preflyt reads Phoenix&apos;s public API and never connects a wallet, signs or
          trades. Not financial advice; rules and past counts, not forecasts.
        </span>
        <a href="https://github.com/Krit-Jain/Preflyt" rel="noreferrer">
          Source on GitHub
        </a>
      </footer>
    </div>
  );
}
