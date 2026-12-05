import { useEffect, useState } from "react";
import type { Dec, Side } from "@preflyt/engine";
import { loadClosureDataset } from "../data/history.js";
import { historyFor, leverageTable, type ClosureDataset } from "../model/history.js";
import type { MarketSummary } from "../model/market.js";
import { HistoryChart } from "./HistoryChart.js";
import { Label } from "./Label.js";

interface Props {
  readonly summary: MarketSummary;
  readonly side: Side;
  /** The checked position's adverse distance to liquidation (null: none), or null before any check. */
  readonly check: { readonly adverseDistance: Dec | null } | null;
}

export function History({ summary, side, check }: Props) {
  const adverseDistance = check?.adverseDistance ?? null;
  const [dataset, setDataset] = useState<ClosureDataset | null | "loading">("loading");
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    let current = true;
    setDataset("loading");
    loadClosureDataset(summary.symbol).then(
      (d) => current && setDataset(d),
      () => current && setDataset(null),
    );
    return () => {
      current = false;
    };
  }, [summary.symbol]);

  if (dataset === "loading") return <section className="panel">Loading past closures…</section>;
  const n = dataset?.closures.length ?? 0;
  if (!dataset || n === 0)
    return (
      <section className="panel">
        <h2>Past closures</h2>
        <p className="sub">
          Phoenix has no measured closure for {summary.symbol} yet; it was listed recently.
        </p>
      </section>
    );

  const risk = {
    maintenanceFraction: summary.maintenanceFraction,
    tierMaxLeverage: summary.maxLeverage,
  };
  const view =
    adverseDistance && adverseDistance.gt(0) ? historyFor(dataset, side, adverseDistance) : null;
  const table = leverageTable(dataset, side, risk, summary.maxLeverage);
  const first = dataset.closures[0]?.startUtc.slice(0, 10);
  const last = dataset.closures.at(-1)?.reopenUtc.slice(0, 10);

  return (
    <section className="panel" aria-labelledby="history-title">
      <h2 id="history-title">
        Past closures on Phoenix
        <Label kind="HISTORICAL" />
      </h2>
      <p className="sub">
        {n} weekends and holidays of {summary.symbol} on Phoenix, {first} to {last}, from
        Phoenix&apos;s own index and mark price history. Counts of the past, not a forecast.
      </p>

      {!check ? null : view ? (
        <p style={{ fontSize: 17, margin: "0 0 4px" }}>
          Of the past <strong>{view.count.sampleSize}</strong> closures,{" "}
          <strong>{view.count.total}</strong> would have reached a liquidation price this far away:{" "}
          {view.count.duringClosure} while closed, {view.count.atReopenOnly} only at the reopen.
        </p>
      ) : (
        <p>
          {adverseDistance
            ? "The position is already at its liquidation price, so every past closure would count."
            : "The position has no liquidation price, so no past closure would have liquidated it."}
        </p>
      )}
      {view && !view.count.isSufficient && (
        <p className="small muted" style={{ margin: "0 0 8px" }}>
          Fewer than 20 closures: too few to read much into.
        </p>
      )}

      {view && adverseDistance && (
        <>
          <HistoryChart
            rows={view.rows}
            adverseDistance={adverseDistance}
            boundFraction={summary.boundFraction}
            side={side}
          />
          <button
            className="link-button small"
            type="button"
            onClick={() => setShowTable(!showTable)}
            aria-expanded={showTable}
          >
            {showTable ? "Hide" : "Show"} the closures as a table
          </button>
          {showTable && (
            <table style={{ marginTop: 8 }}>
              <thead>
                <tr>
                  <th>Closure start</th>
                  <th className="r">Largest move against you while closed</th>
                  <th className="r">Move at reopen against you</th>
                  <th>Would have</th>
                </tr>
              </thead>
              <tbody>
                {view.rows.map((r) => (
                  <tr key={r.startUtc.toISOString()}>
                    <td>{r.startUtc.toISOString().slice(0, 10)}</td>
                    <td className="r num">{r.closureAdverse.times(100).toFixed(2)}%</td>
                    <td className="r num">{r.reopenAdverse.times(100).toFixed(2)}%</td>
                    <td>
                      {r.crossed === "during"
                        ? "Crossed while closed"
                        : r.crossed === "reopen"
                          ? "Crossed at reopen"
                          : "Not crossed"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      <h2 style={{ marginTop: 20 }}>
        By leverage, for a new {side} at the last real-market price
        <Label kind="HISTORICAL" />
      </h2>
      <table>
        <thead>
          <tr>
            <th>Leverage</th>
            <th className="r">Crossed while closed</th>
            <th className="r">Crossed only at reopen</th>
            <th className="r">Of closures</th>
          </tr>
        </thead>
        <tbody>
          {table.map((row) => (
            <tr key={row.leverage}>
              <td className="num">{row.leverage}x</td>
              <td className="r num">{row.duringClosure}</td>
              <td className="r num">{row.atReopenOnly}</td>
              <td className="r num">{row.sampleSize}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small muted" style={{ margin: "10px 0 0" }}>
        Uses today&apos;s maximum leverage and maintenance margin. Data retrieved{" "}
        {dataset.source.retrievedAt.slice(0, 10)}; method and sources in the project&apos;s research
        notes.
      </p>
    </section>
  );
}
