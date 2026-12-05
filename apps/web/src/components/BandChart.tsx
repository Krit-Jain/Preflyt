import { toDec } from "@preflyt/engine";
import type { CheckResult } from "../model/check.js";
import { usd } from "../model/format.js";
import type { MarketSummary } from "../model/market.js";

const W = 640;
const H = 118;
const BAND_TOP = 38;
const BAND_BOTTOM = 70;

/** One price axis: the closed-market bounds, the last real-market price, the mark and the liquidation price. */
export function BandChart({ result, summary }: { result: CheckResult; summary: MarketSummary }) {
  const { closure, liquidationPriceUsd: liq } = result.verdict;
  const entry = toDec(result.position.entryPriceUsd, "entryPriceUsd");
  const prices = [
    closure.bandMinUsd,
    closure.bandMaxUsd,
    summary.referenceUsd,
    summary.markUsd,
    entry,
  ]
    .concat(liq ? [liq] : [])
    .map((d) => Number(d.toString()));
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const pad = (hi - lo) * 0.1 || 1;
  const x = (v: { toString(): string }) =>
    24 + ((Number(v.toString()) - (lo - pad)) / (hi - lo + 2 * pad)) * (W - 48);

  const bandX = x(closure.bandMinUsd);
  const bandW = x(closure.bandMaxUsd) - bandX;
  const ref = x(summary.referenceUsd);
  const liqX = liq ? x(liq) : null;
  const entryX = x(entry);
  // Skip the entry tick when it sits on another label.
  const showEntry = Math.abs(entryX - ref) > 40 && (liqX === null || Math.abs(entryX - liqX) > 70);

  return (
    <figure className="chart" style={{ margin: 0 }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Bounds ${usd(closure.bandMinUsd)} to ${usd(closure.bandMaxUsd)}; liquidation ${liq ? usd(liq) : "none"}`}
      >
        <rect
          x={bandX}
          y={BAND_TOP}
          width={bandW}
          height={BAND_BOTTOM - BAND_TOP}
          rx={4}
          fill="var(--accent)"
          fillOpacity={0.14}
          stroke="var(--accent)"
          strokeOpacity={0.6}
        >
          <title>{`Closed-market bounds: ${usd(closure.bandMinUsd)} to ${usd(closure.bandMaxUsd)}`}</title>
        </rect>
        <text x={bandX} y={BAND_BOTTOM + 16} textAnchor="middle" className="num">
          {usd(closure.bandMinUsd)}
        </text>
        <text x={bandX + bandW} y={BAND_BOTTOM + 16} textAnchor="middle" className="num">
          {usd(closure.bandMaxUsd)}
        </text>

        <line
          x1={ref}
          x2={ref}
          y1={BAND_TOP - 6}
          y2={BAND_BOTTOM}
          stroke="var(--text-2)"
          strokeWidth={2}
        />
        <text x={ref} y={BAND_TOP - 12} textAnchor="middle">
          Last real-market price {usd(summary.referenceUsd)}
        </text>

        <circle
          cx={x(summary.markUsd)}
          cy={(BAND_TOP + BAND_BOTTOM) / 2}
          r={5}
          fill="var(--text)"
          stroke="var(--panel)"
          strokeWidth={2}
        >
          <title>{`Mark price now: ${usd(summary.markUsd)}`}</title>
        </circle>

        {showEntry && (
          <g>
            <path d={`M ${entryX} ${BAND_BOTTOM + 2} l -5 8 h 10 z`} fill="var(--text-2)" />
            <text x={entryX} y={BAND_BOTTOM + 30} textAnchor="middle">
              Entry {usd(entry)}
            </text>
          </g>
        )}

        {liq && liqX !== null && (
          <g>
            <line
              x1={liqX}
              x2={liqX}
              y1={BAND_TOP - 8}
              y2={H - 18}
              stroke="var(--critical)"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
            <text x={liqX} y={H - 4} textAnchor="middle" style={{ fill: "var(--text)" }}>
              Liquidation {usd(liq)}
            </text>
            <title>{`Liquidation price: ${usd(liq)}`}</title>
          </g>
        )}
      </svg>
      <figcaption className="legend">
        <span>
          <span className="swatch" style={{ background: "var(--accent)", opacity: 0.6 }} />
          Closed-market bounds
        </span>
        <span>
          <span className="swatch" style={{ background: "var(--text)", borderRadius: "50%" }} />
          Mark now
        </span>
        <span>
          <span className="swatch" style={{ background: "var(--critical)" }} />
          Liquidation
        </span>
      </figcaption>
    </figure>
  );
}
