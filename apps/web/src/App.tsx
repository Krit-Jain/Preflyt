import { useEffect, useMemo, useState } from "react";
import { toSessionCalendar, type VenuePosition } from "@preflyt/adapters";
import { Dec, ReportFormatError, type ShareableReport } from "@preflyt/engine";
import {
  calendarIdOf,
  loadLiveSnapshot,
  loadRecordedSnapshot,
  type DataMode,
  type MarketSnapshot,
} from "./data/source.js";
import { buildCheck, type PositionDraft } from "./model/check.js";
import { etTime, pct, usd } from "./model/format.js";
import { marketSummary } from "./model/market.js";
import { decodeReport, inputFromReport, plain, reportFor } from "./model/share.js";
import { Header } from "./components/Header.js";
import { History } from "./components/History.js";
import { MarketPanel } from "./components/MarketPanel.js";
import { PositionForm } from "./components/PositionForm.js";
import { ShareButton } from "./components/ShareButton.js";
import { Timeline } from "./components/Timeline.js";
import { Verdict } from "./components/Verdict.js";
import { WalletLookup } from "./components/WalletLookup.js";

type Shared = { report: ShareableReport } | { error: string } | null;

function readShared(): Shared {
  if (location.hash.length < 2) return null;
  try {
    return { report: decodeReport(location.hash) };
  } catch (error) {
    return { error: error instanceof ReportFormatError ? error.message : "unreadable link" };
  }
}

const DEFAULT_DRAFT: PositionDraft = {
  side: "long",
  entryPriceUsd: "",
  positionUsd: "1000",
  leverage: "10",
};

export function App() {
  const shared = useMemo(readShared, []);
  const sharedInput = shared && "report" in shared ? inputFromReport(shared.report) : null;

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
  const [walletPosition, setWalletPosition] = useState<VenuePosition | null>(
    sharedInput?.kind === "wallet" ? sharedInput.position : null,
  );

  useEffect(() => {
    let current = true;
    const load = mode === "LIVE" ? loadLiveSnapshot() : loadRecordedSnapshot();
    load.then(
      (s) => current && setSnapshot(s),
      () => {
        // Rule: never fall back silently. The banner says live data failed.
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

  useEffect(() => {
    if (summary && draft.entryPriceUsd === "")
      setDraft((d) => ({ ...d, entryPriceUsd: plain(summary.referenceUsd, 2) }));
  }, [summary, draft.entryPriceUsd]);

  function chooseSymbol(next: string) {
    setSymbol(next);
    setDraft((d) => ({ ...d, entryPriceUsd: "" }));
  }

  const input =
    tab === "wallet"
      ? walletPosition && walletPosition.symbol === symbol
        ? ({ kind: "wallet", position: walletPosition } as const)
        : null
      : ({ kind: "manual", draft } as const);
  const outcome = snapshot && input ? buildCheck(snapshot, symbol, input, at) : null;
  const view = snapshot?.markets.find((m) => m.symbol === symbol);
  const calendar = view && snapshot?.calendars.get(calendarIdOf(view));

  return (
    <div className="page">
      <Header
        mode={mode}
        onMode={(m) => {
          setLiveFailed(false);
          setMode(m);
        }}
      />

      {liveFailed && (
        <div className="notice" role="status">
          Phoenix&apos;s live data did not load, so this page shows the recording from{" "}
          {snapshot ? etTime(new Date(snapshot.retrievedAt)) : "5 Dec 2026"}. Every number is
          labelled RECORDED.
        </div>
      )}
      {!liveFailed && snapshot?.mode === "RECORDED" && (
        <div className="notice" role="status">
          Recorded data: Phoenix as of {etTime(new Date(snapshot.retrievedAt))}, during the weekend
          closure. Works offline; everything is shown as of that moment.
        </div>
      )}
      {shared && "error" in shared && (
        <div className="notice">This shared link could not be read ({shared.error}).</div>
      )}
      {shared && "report" in shared && (
        <div className="notice info">
          Opened from a shared check made {etTime(new Date(shared.report.evaluatedAt))}, which used{" "}
          {shared.report.market.source} data: last real-market price{" "}
          {usd(new Dec(shared.report.market.referencePriceUsd))}, bounds ±
          {pct(new Dec(shared.report.market.boundFraction))}. It is re-run below with{" "}
          {snapshot?.mode ?? mode} data.
        </div>
      )}

      {!snapshot ? (
        <div className="panel">Loading Phoenix markets…</div>
      ) : (
        <div className="grid">
          <div className="stack">
            <MarketPanel
              markets={snapshot.markets}
              symbol={symbol}
              onSymbol={chooseSymbol}
              summary={summary}
              mode={snapshot.mode}
              now={at}
            />
            <section className="panel" aria-label="Your position">
              <div className="segmented" role="group" aria-label="How to enter a position">
                <button
                  type="button"
                  aria-pressed={tab === "manual"}
                  onClick={() => setTab("manual")}
                >
                  Enter a position
                </button>
                <button
                  type="button"
                  aria-pressed={tab === "wallet"}
                  onClick={() => setTab("wallet")}
                >
                  Look up a wallet
                </button>
              </div>
              {tab === "manual" ? (
                <PositionForm
                  draft={draft}
                  onDraft={setDraft}
                  errors={outcome && !outcome.ok ? outcome.errors : {}}
                  maxLeverage={summary?.maxLeverage.toString() ?? null}
                />
              ) : (
                <WalletLookup
                  mode={snapshot.mode}
                  equitySymbols={new Set(snapshot.markets.map((m) => m.symbol))}
                  selected={walletPosition}
                  onPick={(p) => {
                    setWalletPosition(p);
                    setSymbol(p.symbol);
                  }}
                />
              )}
            </section>
            {outcome?.ok && (
              <ShareButton
                report={reportFor(symbol, outcome.result, snapshot.mode, snapshot.retrievedAt)}
              />
            )}
            {calendar && (
              <Timeline calendar={toSessionCalendar(calendar)} now={at} mode={snapshot.mode} />
            )}
          </div>

          <div className="stack">
            {outcome?.ok && summary ? (
              <Verdict result={outcome.result} summary={summary} />
            ) : (
              <section className="panel">
                {outcome && !outcome.ok && outcome.errors.market
                  ? outcome.errors.market
                  : tab === "wallet"
                    ? "Look up a wallet to check its stock perp positions."
                    : "Enter a position to see when it can be liquidated."}
              </section>
            )}
            {summary && (
              <History
                summary={summary}
                side={outcome?.ok ? outcome.result.position.side : draft.side}
                check={
                  outcome?.ok
                    ? { adverseDistance: outcome.result.verdict.closure.adverseDistanceFraction }
                    : null
                }
              />
            )}
          </div>
        </div>
      )}

      <footer className="footer">
        Preflyt reads Phoenix&apos;s public API and never connects a wallet, signs or trades. It is
        not financial advice: it shows Phoenix&apos;s rules and past counts, not forecasts. Open
        source:{" "}
        <a href="https://github.com/Krit-Jain/Preflyt" rel="noreferrer">
          github.com/Krit-Jain/Preflyt
        </a>
        .
      </footer>
    </div>
  );
}
