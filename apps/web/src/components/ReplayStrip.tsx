import { useState } from "react";
import type { RiskTier, ScenarioOutcome, StateAt } from "@preflyt/engine";
import type { AccountReplay } from "../model/replay.js";
import { shortDate, usd } from "../model/format.js";
import { Label } from "./Label.js";

export const TIER: Record<RiskTier, { word: string; meaning: string }> = {
  healthy: { word: "Above maintenance", meaning: "No liquidation." },
  liquidatable: {
    word: "Liquidatable",
    meaning: "Below maintenance: Phoenix sells the position on its order book.",
  },
  backstop: {
    word: "Backstop",
    meaning: "Below the backstop threshold: a backstop account takes the position over.",
  },
  highRisk: {
    word: "ADL-eligible",
    meaning:
      "Below the high-risk threshold: Phoenix may auto-deleverage, closing profitable traders on the other side.",
  },
  underwater: {
    word: "No collateral left",
    meaning: "Equity at or below zero: the loss exceeds the account's collateral.",
  },
};

const ORDER: readonly RiskTier[] = [
  "healthy",
  "liquidatable",
  "backstop",
  "highRisk",
  "underwater",
];
const CELL = 14;
const GAP = 2;
const ROW_LABEL = 92;

function cellTitle(o: ScenarioOutcome, when: string, s: StateAt): string {
  return `${shortDate(o.startUtc)}, ${when}: ${TIER[s.tier].word}. Equity ${usd(s.equityUsd)} against maintenance ${usd(s.maintenanceUsd)}.`;
}

function closest(outcomes: readonly ScenarioOutcome[], pick: (o: ScenarioOutcome) => StateAt) {
  let best: ScenarioOutcome | null = null;
  for (const o of outcomes) {
    const s = pick(o);
    if (
      !best ||
      s.equityUsd.minus(s.maintenanceUsd).lt(pick(best).equityUsd.minus(pick(best).maintenanceUsd))
    )
      best = o;
  }
  return best;
}

/** One account replayed over every past closure: one column per closure, two channels. */
export function ReplayStrip({ replay }: { replay: AccountReplay | "loading" }) {
  const [showTable, setShowTable] = useState(false);
  if (replay === "loading") return <p className="small muted">Replaying past closures…</p>;
  const { result, heldFixed } = replay;
  const n = result.sampleSize;
  if (n === 0)
    return (
      <p className="small muted">
        No past closure priced all of this account&apos;s stock positions at once, so there is
        nothing to replay yet.
      </p>
    );

  const hits = result.count.duringClosure + result.count.atReopenOnly;
  const width = ROW_LABEL + n * (CELL + GAP);
  const rows = [
    { when: "while closed", label: "While closed", pick: (o: ScenarioOutcome) => o.during },
    { when: "at the reopen", label: "At reopen", pick: (o: ScenarioOutcome) => o.reopen },
  ] as const;
  const near = closest(result.outcomes, (o) => o.during);
  const nearReopen = closest(result.outcomes, (o) => o.reopen);
  const used = ORDER.filter((t) =>
    result.outcomes.some((o) => o.during.tier === t || o.reopen.tier === t),
  );

  return (
    <div className="replay">
      <p className="stress-title">
        Of the past <span className="num">{n}</span> closures, replayed on today&apos;s positions:{" "}
        <span className="num">{hits}</span> would have reached liquidation{" "}
        <Label kind="HISTORICAL" /> <Label kind="MODELLED" />
      </p>
      <p className="small muted" style={{ margin: "0 0 10px" }}>
        {result.count.duringClosure} while the market was closed, {result.count.atReopenOnly} only
        at the reopen.
        {result.worst.atReopen && result.worst.atReopen !== "healthy"
          ? ` Worst at a reopen: ${TIER[result.worst.atReopen].word.toLowerCase()}.`
          : ""}
        {near && nearReopen
          ? ` Closest calls: ${shortDate(near.startUtc)} while closed (equity ${usd(near.during.equityUsd)} against ${usd(near.during.maintenanceUsd)}), ${shortDate(nearReopen.startUtc)} at the reopen (${usd(nearReopen.reopen.equityUsd)} against ${usd(nearReopen.reopen.maintenanceUsd)}).`
          : ""}
      </p>

      <div className="table-scroll">
        <svg
          className="replay-strip"
          width={width}
          height={2 * (CELL + GAP) + 18}
          role="img"
          aria-label={`${n} past closures, ${hits} reaching liquidation. Use the table for details.`}
        >
          {rows.map((row, r) => (
            <g key={row.label} transform={`translate(0 ${r * (CELL + GAP)})`}>
              <text x={0} y={CELL - 3} className="replay-row">
                {row.label}
              </text>
              {result.outcomes.map((o, i) => {
                const s = row.pick(o);
                return (
                  <rect
                    key={o.startUtc.toISOString()}
                    x={ROW_LABEL + i * (CELL + GAP)}
                    y={0}
                    width={CELL}
                    height={CELL}
                    rx={3}
                    className={`tier ${s.tier}`}
                  >
                    <title>{cellTitle(o, row.when, s)}</title>
                  </rect>
                );
              })}
            </g>
          ))}
          <text x={ROW_LABEL} y={2 * (CELL + GAP) + 14} className="replay-axis">
            {shortDate(result.outcomes[0]?.startUtc ?? new Date())}
          </text>
          <text x={width} y={2 * (CELL + GAP) + 14} className="replay-axis" textAnchor="end">
            {shortDate(result.outcomes.at(-1)?.startUtc ?? new Date())}
          </text>
        </svg>
      </div>
      <ul className="replay-legend" aria-label="Legend">
        {used.map((t) => (
          <li key={t} title={TIER[t].meaning}>
            <span className={`swatch tier ${t}`} aria-hidden="true" /> {TIER[t].word}
          </li>
        ))}
      </ul>

      <p className="small faint" style={{ margin: "8px 0 0" }}>
        Each column is one past closure: every stock position takes that closure&apos;s worst mark
        against it (held to today&apos;s bounds), then that closure&apos;s reopen move, together.
        Today&apos;s risk factors are used throughout; Phoenix may have used others then.
        {n < 20 ? " Fewer than 20 closures: read it lightly." : ""}
        {result.incomplete.length > 0
          ? ` ${result.incomplete.length} earlier closure${result.incomplete.length === 1 ? " is" : "s are"} left out because a market was not listed yet.`
          : ""}
        {heldFixed.length > 0 ? ` ${heldFixed.join(", ")} stay at today's price.` : ""}
      </p>
      <button className="link-button small" type="button" onClick={() => setShowTable((v) => !v)}>
        {showTable ? "Hide the table" : "Show every closure as a table"}
      </button>
      {showTable && (
        <div className="table-scroll">
          <table style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>Closure</th>
                <th className="r">Equity while closed</th>
                <th className="r">Maintenance</th>
                <th>While closed</th>
                <th className="r">Equity at reopen</th>
                <th>At reopen</th>
              </tr>
            </thead>
            <tbody>
              {result.outcomes.map((o) => (
                <tr key={o.startUtc.toISOString()}>
                  <td>{shortDate(o.startUtc)}</td>
                  <td className="r num">{usd(o.during.equityUsd)}</td>
                  <td className="r num">{usd(o.during.maintenanceUsd)}</td>
                  <td>{TIER[o.during.tier].word}</td>
                  <td className="r num">{usd(o.reopen.equityUsd)}</td>
                  <td>{TIER[o.reopen.tier].word}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
