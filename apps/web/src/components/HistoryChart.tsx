import { useState } from "react";
import type { Dec, Side } from "@preflyt/engine";
import { pct } from "../model/format.js";
import type { HistoryRow } from "../model/history.js";

const W = 640;
const H = 210;
const M = { top: 14, right: 12, bottom: 26, left: 44 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;
const STEPS = [0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2];

interface Props {
  readonly rows: readonly HistoryRow[];
  readonly adverseDistance: Dec;
  readonly boundFraction: Dec;
  readonly side: Side;
}

const n = (d: Dec) => Number(d.toString());
const month = (d: Date) =>
  d.toLocaleString("en-US", { month: "short", timeZone: "America/New_York" });

/** Each past closure as a column: how far the mark moved against the position, and where it reopened. */
export function HistoryChart({ rows, adverseDistance, boundFraction, side }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState(false);
  const liq = n(adverseDistance);
  const bound = n(boundFraction);
  const dataMax = Math.max(
    bound,
    ...rows.map((r) => Math.max(n(r.closureAdverse), n(r.reopenAdverse))),
  );
  const liqOnChart = liq <= dataMax * 1.5;
  const yMax = (liqOnChart ? Math.max(dataMax, liq) : dataMax) * 1.12;
  const yMin = Math.min(0, ...rows.map((r) => n(r.reopenAdverse))) * 1.12;
  const y = (v: number) => M.top + ((yMax - v) / (yMax - yMin)) * PH;
  const step = STEPS.find((s) => (yMax - yMin) / s <= 6) ?? 0.5;
  const ticks: number[] = [];
  for (let t = Math.ceil(yMin / step) * step; t <= yMax; t += step)
    ticks.push(Number(t.toFixed(4)));

  const col = PW / rows.length;
  const barW = Math.min(14, col * 0.45);
  const cx = (i: number) => M.left + col * (i + 0.5);
  const hovered = hover === null ? null : rows[hover];

  return (
    <figure
      className="chart"
      style={{ margin: "8px 0" }}
      onMouseLeave={() => {
        if (!pinned) setHover(null);
      }}
    >
      <div className="legend">
        <span>
          <span className="swatch" style={{ background: "var(--series-closure)" }} />
          Largest move against a {side} while closed
        </span>
        <span>
          <span
            className="swatch"
            style={{ background: "var(--series-reopen)", borderRadius: "50%" }}
          />
          Move at reopen
        </span>
        <span>
          <span
            className="swatch"
            style={{ background: "var(--critical-tint)", border: "1px solid var(--critical)" }}
          />
          Would have crossed
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${rows.length} past closures; liquidation ${pct(adverseDistance)} away.`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
            <text x={M.left - 6} y={y(t) + 4} textAnchor="end" className="num">
              {(t * 100).toFixed(step < 0.01 ? 1 : 0)}%
            </text>
          </g>
        ))}
        {rows.map((r, i) =>
          r.crossed ? (
            <rect
              key={`c${i}`}
              x={cx(i) - col / 2 + 1}
              y={M.top}
              width={col - 2}
              height={PH}
              fill="var(--critical-tint)"
            />
          ) : null,
        )}
        <line
          x1={M.left}
          x2={W - M.right}
          y1={y(bound)}
          y2={y(bound)}
          stroke="var(--ink-3)"
          strokeDasharray="2 3"
        />
        <text x={W - M.right} y={y(bound) - 5} textAnchor="end">
          Bounds ±{pct(boundFraction, 1)}
        </text>
        {liqOnChart && (
          <>
            <line
              x1={M.left}
              x2={W - M.right}
              y1={y(liq)}
              y2={y(liq)}
              stroke="var(--critical)"
              strokeWidth={2}
              strokeDasharray="6 4"
            />
            <text x={M.left + 4} y={y(liq) - 5} style={{ fill: "var(--critical)" }}>
              Your liquidation, {pct(adverseDistance, 1)} away
            </text>
          </>
        )}
        {rows.map((r, i) => {
          const v = n(r.closureAdverse);
          const top = y(Math.max(v, 0));
          return (
            <g key={i}>
              {v > 0 && (
                <rect
                  x={cx(i) - barW / 2}
                  y={top}
                  width={barW}
                  height={y(0) - top}
                  rx={2}
                  fill="var(--series-closure)"
                />
              )}
              <circle
                cx={cx(i)}
                cy={y(n(r.reopenAdverse))}
                r={4}
                fill="var(--series-reopen)"
                stroke="var(--surface)"
                strokeWidth={2}
              />
              {(i === 0 || month(r.startUtc) !== month(rows[i - 1]?.startUtc ?? r.startUtc)) && (
                <text x={cx(i)} y={H - 8} textAnchor="middle">
                  {month(r.startUtc)}
                </text>
              )}
              <rect
                x={cx(i) - col / 2}
                y={M.top}
                width={col}
                height={PH}
                fill="transparent"
                onMouseEnter={() => {
                  if (!pinned) setHover(i);
                }}
                onClick={() => {
                  setPinned(!(pinned && hover === i));
                  setHover(i);
                }}
                onFocus={() => setHover(i)}
                tabIndex={-1}
              />
            </g>
          );
        })}
        <line x1={M.left} x2={W - M.right} y1={y(0)} y2={y(0)} stroke="var(--ink-3)" />
      </svg>
      {!liqOnChart && (
        <p className="small muted" style={{ margin: "4px 0 0" }}>
          Your liquidation is {pct(adverseDistance, 1)} away, above the top of the chart: no past
          closure came close.
        </p>
      )}
      {hovered && hover !== null && (
        <div className="tooltip" style={{ left: `${(cx(hover) / W) * 100}%`, top: 40 }}>
          <strong>{hovered.startUtc.toISOString().slice(0, 10)}</strong>
          <div className="num">While closed: {pct(hovered.closureAdverse)} against</div>
          <div className="num">At reopen: {pct(hovered.reopenAdverse)} against</div>
          <div>
            {hovered.crossed === "during"
              ? "Would have crossed while closed"
              : hovered.crossed === "reopen"
                ? "Would have crossed at reopen"
                : "Would not have crossed"}
          </div>
        </div>
      )}
    </figure>
  );
}
