import { useEffect, useRef, useState } from "react";
import { Dec, toDec } from "@preflyt/engine";
import type { CheckResult } from "../model/check.js";
import { probePrice } from "../model/explore.js";
import { pct, usd } from "../model/format.js";
import type { MarketSummary } from "../model/market.js";
import { StatusMark } from "./Verdict.js";

const W = 760;
const H = 150;
const PAD = 28;
const BAND_TOP = 54;
const BAND_BOTTOM = 92;

const n = (d: { toString(): string }) => Number(d.toString());

export function PriceExplorer({
  result,
  summary,
}: {
  result: CheckResult;
  summary: MarketSummary;
}) {
  const { closure, liquidationPriceUsd: liq } = result.verdict;
  const side = result.position.side;
  const entry = toDec(result.position.entryPriceUsd, "entryPriceUsd");
  const [probe, setProbe] = useState<Dec>(closure.adverseBandEdgeUsd);
  const dragging = useRef(false);

  // A new position or market starts the probe at the edge of the bounds on the losing side.
  useEffect(
    () => setProbe(closure.adverseBandEdgeUsd),
    [closure.adverseBandEdgeUsd.toString(), side],
  );

  const span = n(closure.bandMaxUsd) - n(closure.bandMinUsd);
  const liqNear = liq !== null && Math.abs(n(liq) - n(summary.referenceUsd)) < span * 2.2;
  const prices = [
    n(closure.bandMinUsd),
    n(closure.bandMaxUsd),
    n(summary.markUsd),
    n(entry),
    ...(liq && liqNear ? [n(liq)] : []),
  ];
  const lo = Math.min(...prices) - span * 0.18;
  const hi = Math.max(...prices) + span * 0.18;
  const x = (v: number) => PAD + ((v - lo) / (hi - lo)) * (W - 2 * PAD);
  const priceAt = (px: number) => lo + ((px - PAD) / (W - 2 * PAD)) * (hi - lo);
  const clamp = (v: number) => Math.min(hi, Math.max(lo, v));
  const setFromPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setProbe(new Dec(clamp(priceAt(px)).toFixed(2)));
  };

  const p = probePrice(result, probe);
  const px = x(n(probe));
  const step = n(summary.referenceUsd) * 0.0025;
  const liqX = liq && liqNear ? x(n(liq)) : null;
  // Shade the side of the liquidation price where the position would be closed.
  const zone =
    liqX === null
      ? null
      : side === "long"
        ? { x: PAD, w: liqX - PAD }
        : { x: liqX, w: W - PAD - liqX };

  return (
    <section className="card" id="explorer" aria-labelledby="explorer-title">
      <p className="eyebrow">
        <b>04</b> Price explorer
      </p>
      <h2 id="explorer-title">Drag the price to see where the position breaks</h2>
      <p className="lede">
        While the market is closed the mark can only move inside the bounds. Try the edges.
      </p>
      <figure className="chart" style={{ margin: 0 }}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="presentation"
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            setFromPointer(e);
          }}
          onPointerMove={(e) => dragging.current && setFromPointer(e)}
          onPointerUp={() => {
            dragging.current = false;
          }}
          style={{ cursor: "ew-resize" }}
        >
          {zone && zone.w > 0 && (
            <rect
              x={zone.x}
              y={BAND_TOP - 14}
              width={zone.w}
              height={BAND_BOTTOM - BAND_TOP + 28}
              fill="var(--critical-tint)"
            />
          )}
          <line
            className="grid"
            x1={PAD}
            x2={W - PAD}
            y1={(BAND_TOP + BAND_BOTTOM) / 2}
            y2={(BAND_TOP + BAND_BOTTOM) / 2}
          />
          <rect
            x={x(n(closure.bandMinUsd))}
            y={BAND_TOP}
            width={x(n(closure.bandMaxUsd)) - x(n(closure.bandMinUsd))}
            height={BAND_BOTTOM - BAND_TOP}
            rx={6}
            fill="var(--band-fill)"
            stroke="var(--band-edge)"
          />
          <text x={x(n(closure.bandMinUsd))} y={BAND_BOTTOM + 16} textAnchor="middle">
            {usd(closure.bandMinUsd)}
          </text>
          <text x={x(n(closure.bandMaxUsd))} y={BAND_BOTTOM + 16} textAnchor="middle">
            {usd(closure.bandMaxUsd)}
          </text>
          <line
            x1={x(n(summary.referenceUsd))}
            x2={x(n(summary.referenceUsd))}
            y1={BAND_TOP}
            y2={BAND_BOTTOM}
            stroke="var(--ink-2)"
            strokeWidth={1.5}
          />
          <circle
            cx={x(n(summary.markUsd))}
            cy={(BAND_TOP + BAND_BOTTOM) / 2}
            r={4.5}
            fill="var(--ink)"
            stroke="var(--surface)"
            strokeWidth={2}
          >
            <title>{`Mark now ${usd(summary.markUsd)}`}</title>
          </circle>
          <path d={`M ${x(n(entry))} ${BAND_BOTTOM + 2} l -5 8 h 10 z`} fill="var(--ink-2)">
            <title>{`Entry ${usd(entry)}`}</title>
          </path>
          {liqX !== null && liq && (
            <g>
              <line
                x1={liqX}
                x2={liqX}
                y1={BAND_TOP - 14}
                y2={BAND_BOTTOM + 14}
                stroke="var(--critical)"
                strokeWidth={2}
                strokeDasharray="5 4"
              />
              <text x={liqX} y={H - 6} textAnchor="middle" style={{ fill: "var(--critical)" }}>
                liquidation {usd(liq)}
              </text>
            </g>
          )}
          <g>
            <line
              x1={px}
              x2={px}
              y1={26}
              y2={BAND_BOTTOM + 6}
              stroke="var(--ink)"
              strokeWidth={2}
            />
            <circle
              cx={px}
              cy={26}
              r={9}
              fill="var(--surface)"
              stroke="var(--ink)"
              strokeWidth={2.5}
              tabIndex={0}
              role="slider"
              aria-label="Hypothetical price"
              aria-valuemin={Math.round(lo)}
              aria-valuemax={Math.round(hi)}
              aria-valuenow={n(probe)}
              aria-valuetext={`${usd(probe)}, ${p.liquidated ? "liquidated" : "still open"}`}
              onKeyDown={(e) => {
                const delta =
                  e.key === "ArrowRight" || e.key === "ArrowUp"
                    ? step
                    : e.key === "ArrowLeft" || e.key === "ArrowDown"
                      ? -step
                      : 0;
                if (e.key === "Home") setProbe(closure.bandMinUsd);
                if (e.key === "End") setProbe(closure.bandMaxUsd);
                if (delta) {
                  e.preventDefault();
                  setProbe(new Dec(clamp(n(probe) + delta).toFixed(2)));
                }
              }}
            />
            <text x={px} y={12} textAnchor="middle" style={{ fill: "var(--ink)", fontWeight: 600 }}>
              {usd(probe)}
            </text>
          </g>
        </svg>
      </figure>
      <div className="readout" aria-live="polite">
        <StatusMark status={p.liquidated ? "fail" : p.insideBounds ? "pass" : "info"} />
        <div>
          <div>
            <span className="price">{usd(probe)}</span>{" "}
            <span className="muted">
              <span className="num">{pct(p.moveFraction)}</span> from the last real price
            </span>
          </div>
          <div className="small muted">
            {p.insideBounds
              ? "Inside the bounds: the closed-market mark can reach this."
              : "Outside the bounds: only reachable at the reopen."}{" "}
            {p.liquidated
              ? "The position would be liquidated here."
              : p.equityUsd && p.maintenanceUsd
                ? `Still open: equity ${usd(p.equityUsd)} against ${usd(p.maintenanceUsd)} maintenance.`
                : "Still open: Phoenix's liquidation estimate is not reached."}
          </div>
        </div>
      </div>
      <div className="presets" role="group" aria-label="Jump to a price">
        <button className="btn small" type="button" onClick={() => setProbe(closure.bandMinUsd)}>
          Lower bound
        </button>
        <button
          className="btn small"
          type="button"
          onClick={() => setProbe(new Dec(summary.referenceUsd))}
        >
          Last real price
        </button>
        <button className="btn small" type="button" onClick={() => setProbe(closure.bandMaxUsd)}>
          Upper bound
        </button>
        {liq && (
          <button className="btn small" type="button" onClick={() => setProbe(liq)}>
            Liquidation
          </button>
        )}
      </div>
      {liq && !liqNear && (
        <p className="small muted" style={{ margin: "10px 0 0" }}>
          Liquidation, {usd(liq)}, is far outside this scale.
        </p>
      )}
    </section>
  );
}
