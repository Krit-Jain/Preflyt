import { useState } from "react";
import type { Side } from "@preflyt/engine";
import { leverageTable, type ClosureDataset, type HistoryView } from "../model/history.js";
import type { MarketSummary } from "../model/market.js";
import { HistoryChart } from "./HistoryChart.js";
import { Label } from "./Label.js";
import { RecordedWeekendNote } from "./RecordedWeekendNote.js";

interface Props {
  readonly summary: MarketSummary;
  readonly side: Side;
  readonly dataset: ClosureDataset | null | "loading";
  /** Crossings at the checked position's distance; null without a position or liquidation price. */
  readonly view: HistoryView | null;
  readonly currentLeverage: number | null;
  /** Present for a typed position: choosing a row sets the leverage. */
  readonly onUseLeverage?: ((leverage: number) => void) | undefined;
}

export function History({ summary, side, dataset, view, currentLeverage, onUseLeverage }: Props) {
  const [showTable, setShowTable] = useState(false);
  const head = (
    <>
      <p className="eyebrow">
        <b>05</b> Past closures on Phoenix
        <Label kind="HISTORICAL" />
      </p>
      <h2 id="history-title">What past weekends would have done</h2>
    </>
  );
  if (dataset === "loading")
    return (
      <section className="card" id="history" aria-labelledby="history-title">
        {head}
        <p className="lede">Loading…</p>
      </section>
    );
  if (!dataset || dataset.closures.length === 0)
    return (
      <section className="card" id="history" aria-labelledby="history-title">
        {head}
        <p className="lede">
          Phoenix has no measured closure for {summary.symbol} yet; it was listed recently.
        </p>
        <RecordedWeekendNote symbol={summary.symbol} dataset={null} />
      </section>
    );

  const n = dataset.closures.length;
  const risk = {
    maintenanceFraction: summary.maintenanceFraction,
    tierMaxLeverage: summary.maxLeverage,
  };
  const table = leverageTable(dataset, side, risk, summary.maxLeverage);
  const first = dataset.closures[0]?.startUtc.slice(0, 10);
  const last = dataset.closures.at(-1)?.reopenUtc.slice(0, 10);

  return (
    <section className="card" id="history" aria-labelledby="history-title">
      {head}
      <p className="lede">
        {n} closures of {summary.symbol} on Phoenix, {first} to {last}, measured from Phoenix&apos;s
        own index and mark history. Counts of the past, not a forecast: a short history may hold no
        crash or extreme gap, so &ldquo;none crossed&rdquo; is an observation, not a guarantee.
        Today&apos;s bounds and margin rules are applied to every past closure.
      </p>
      <RecordedWeekendNote symbol={summary.symbol} dataset={dataset} />
      {view && (
        <p style={{ fontSize: 18, margin: "0 0 6px", letterSpacing: "-0.2px" }}>
          Of the past <strong className="num">{view.count.sampleSize}</strong>,{" "}
          <strong className="num">{view.count.total}</strong> would have reached a liquidation this
          far away:{" "}
          <span className="muted">
            {view.count.duringClosure} while closed, {view.count.atReopenOnly} at the reopen.
          </span>
        </p>
      )}
      {view && !view.count.isSufficient && (
        <p className="small muted" style={{ margin: 0 }}>
          Fewer than 20 closures: read it lightly.
        </p>
      )}

      {view && (
        <>
          <HistoryChart
            rows={view.rows}
            adverseDistance={view.adverseDistance}
            boundFraction={summary.boundFraction}
            side={side}
          />
          <button
            className="link small"
            type="button"
            onClick={() => setShowTable(!showTable)}
            aria-expanded={showTable}
          >
            {showTable ? "Hide" : "Show"} every closure as a table
          </button>
          {showTable && (
            <table style={{ marginTop: 8 }}>
              <thead>
                <tr>
                  <th>Closure</th>
                  <th className="r">Worst move while closed</th>
                  <th className="r">Move at reopen</th>
                  <th>Would have</th>
                </tr>
              </thead>
              <tbody>
                {view.rows.map((r) => (
                  <tr key={r.startUtc.toISOString()}>
                    <td className="num">{r.startUtc.toISOString().slice(0, 10)}</td>
                    <td className="r num">{r.closureAdverse.times(100).toFixed(2)}%</td>
                    <td className="r num">{r.reopenAdverse.times(100).toFixed(2)}%</td>
                    <td>
                      {r.crossed === "during"
                        ? "Crossed while closed"
                        : r.crossed === "reopen"
                          ? "Crossed at reopen"
                          : "Held"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      <h2 style={{ marginTop: 22, fontSize: 16 }}>
        By leverage, for a new {side} at the last real price
      </h2>
      <p className="lede" style={{ marginBottom: 6 }}>
        {onUseLeverage
          ? "Choose a row to try that leverage."
          : "Uses today's maximum leverage and maintenance margin."}
      </p>
      <table>
        <thead>
          <tr>
            <th>Leverage</th>
            <th className="r">Crossed while closed</th>
            <th className="r">Crossed at reopen</th>
            <th className="r">Of</th>
          </tr>
        </thead>
        <tbody>
          {table.map((row) => (
            <tr
              key={row.leverage}
              className={`${onUseLeverage ? "clickable" : ""}${currentLeverage === row.leverage ? " current" : ""}`}
              onClick={onUseLeverage ? () => onUseLeverage(row.leverage) : undefined}
              tabIndex={onUseLeverage ? 0 : undefined}
              onKeyDown={
                onUseLeverage
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onUseLeverage(row.leverage);
                      }
                    }
                  : undefined
              }
            >
              <td className="num">{row.leverage}x</td>
              <td className="r num">{row.duringClosure}</td>
              <td className="r num">{row.atReopenOnly}</td>
              <td className="r num faint">{row.sampleSize}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small faint" style={{ margin: "10px 0 0" }}>
        Data retrieved {dataset.source.retrievedAt.slice(0, 10)}. Method and every number:{" "}
        <a
          href="https://github.com/Krit-Jain/Preflyt/blob/main/docs/research/phoenix-closed-market-study.md"
          rel="noreferrer"
        >
          the closed-market study
        </a>
        .
      </p>
    </section>
  );
}
