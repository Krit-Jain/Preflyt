import { useMemo, useState } from "react";
import type { SessionCalendar } from "@preflyt/engine";
import { etTime, until } from "../model/format.js";
import { etMidnights, etWeekStart, sessionStrip } from "../model/strip.js";
import type { MarketSummary } from "../model/market.js";
import { Label } from "./Label.js";
import type { DataMode } from "../data/source.js";

const W = 1000;
const H = 74;
const TOP = 22;
const BAR = 30;
const WEEK_MS = 7 * 86_400_000;
const DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  day: "numeric",
});

interface Props {
  readonly calendar: SessionCalendar;
  readonly summary: MarketSummary;
  readonly at: Date;
  readonly mode: DataMode;
}

/** This trading week in US Eastern time: when Phoenix uses real prices and when the bounds apply. */
export function SessionClock({ calendar, summary, at, mode }: Props) {
  const [hoverX, setHoverX] = useState<number | null>(null);
  const start = useMemo(() => etWeekStart(at), [at]);
  const end = new Date(start.getTime() + WEEK_MS);
  const segments = useMemo(
    () => sessionStrip(calendar, start, end),
    [calendar, start, end.getTime()],
  );
  const days = useMemo(() => etMidnights(start, end), [start, end.getTime()]);
  const x = (d: Date) => ((d.getTime() - start.getTime()) / WEEK_MS) * W;
  const nowX = x(at);
  const closed = summary.regime.regime === "CLOSED";
  const period = summary.closedPeriod;

  const hoverTime = hoverX === null ? null : new Date(start.getTime() + (hoverX / W) * WEEK_MS);
  const hoverSegment = hoverTime
    ? segments.find((s) => s.startUtc <= hoverTime && hoverTime < s.endUtc)
    : undefined;

  return (
    <section className="card" id="session" aria-labelledby="session-title">
      <div className="clock-head">
        <div>
          <p className="eyebrow">
            <b>{summary.symbol}</b> session this week
            <Label kind={mode} />
          </p>
          <div className="clock-status" id="session-title">
            {closed
              ? `Closed · reopens ${until(period.reopenUtc, at)}`
              : `Open · closes ${until(period.startUtc, at)}`}
          </div>
        </div>
        <div className="small muted" style={{ textAlign: "right" }}>
          {closed ? `Reopens ${etTime(period.reopenUtc)}` : `Closes ${etTime(period.startUtc)}`}
          <br />
          While closed, the mark stays within ±
          {(Number(summary.boundFraction.toString()) * 100).toFixed(2)}% of the last real price.
        </div>
      </div>
      <figure className="chart" style={{ margin: 0 }} onMouseLeave={() => setHoverX(null)}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Week view: ${segments.filter((s) => s.regime === "CLOSED").length} closed stretches this week.`}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setHoverX(((e.clientX - box.left) / box.width) * W);
          }}
        >
          <defs>
            <pattern
              id="hatch"
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="7" height="7" fill="var(--surface-2)" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="7"
                stroke="var(--ink-3)"
                strokeWidth="2"
                strokeOpacity="0.55"
              />
            </pattern>
          </defs>
          {segments.map((s) => (
            <rect
              key={s.startUtc.toISOString()}
              x={x(s.startUtc)}
              y={TOP}
              width={Math.max(0, x(s.endUtc) - x(s.startUtc))}
              height={BAR}
              fill={s.regime === "CLOSED" ? "url(#hatch)" : "var(--band-fill)"}
              stroke={s.regime === "CLOSED" ? "var(--rule-strong)" : "var(--band-edge)"}
            />
          ))}
          {days.map((d) => (
            <g key={d.toISOString()}>
              <line className="grid" x1={x(d)} x2={x(d)} y1={TOP - 6} y2={TOP + BAR + 4} />
              <text x={x(d) + 4} y={TOP - 8}>
                {DAY.format(d)}
              </text>
            </g>
          ))}
          <line
            x1={nowX}
            x2={nowX}
            y1={TOP - 4}
            y2={TOP + BAR + 6}
            stroke="var(--ink)"
            strokeWidth={2}
          />
          <circle cx={nowX} cy={TOP + BAR + 8} r={4} fill="var(--ink)" />
          <text x={nowX} y={H} textAnchor="middle" style={{ fill: "var(--ink)" }}>
            now
          </text>
          {hoverX !== null && (
            <line
              x1={hoverX}
              x2={hoverX}
              y1={TOP}
              y2={TOP + BAR}
              stroke="var(--ink)"
              strokeOpacity={0.4}
            />
          )}
        </svg>
        {hoverTime && hoverSegment && hoverX !== null && (
          <div className="tooltip" style={{ left: `${(hoverX / W) * 100}%`, top: TOP / 2 }}>
            <div>{etTime(hoverTime)}</div>
            <div>
              {hoverSegment.regime === "CLOSED"
                ? "Closed: Phoenix's book, within the bounds"
                : "Open: real-market prices"}
            </div>
          </div>
        )}
      </figure>
      <div className="legend" style={{ marginTop: 10 }}>
        <span>
          <span
            className="swatch"
            style={{ background: "var(--band-fill)", border: "1px solid var(--band-edge)" }}
          />
          Real-market prices (24/5)
        </span>
        <span>
          <span
            className="swatch"
            style={{
              backgroundColor: "var(--surface-2)",
              backgroundImage:
                "repeating-linear-gradient(45deg, var(--ink-3) 0 2px, transparent 2px 6px)",
              border: "1px solid var(--rule-strong)",
            }}
          />
          Closed: bounded, Phoenix&apos;s own book
        </span>
      </div>
    </section>
  );
}
