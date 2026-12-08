import { Dec, type Side } from "@preflyt/engine";
import { IMPACT } from "../data/impact.js";
import type { MarketSummary } from "../model/market.js";
import { pricePull, reachOf, type Reach } from "../model/pull.js";
import { pct, usd } from "../model/format.js";
import { Label } from "./Label.js";
import type { BookState } from "./useOrderbook.js";

interface Props {
  /** LIVE book, or the one recorded with the offline snapshot. */
  readonly source: "LIVE" | "RECORDED";
  readonly summary: MarketSummary;
  /** Phoenix's index price now: its internal, impact-priced value while closed. */
  readonly oracleUsd: Dec;
  readonly book: BookState;
  readonly position: { readonly side: Side; readonly liquidationUsd: Dec | null } | null;
}

const MIN = 60_000;
const HORIZONS = [30 * MIN, 60 * MIN];
const STUDY_URL =
  "https://github.com/Krit-Jain/Preflyt/blob/main/docs/research/phoenix-impact-pricing.md";
const W = 560;
const PAD = 16;

function minutes(ms: Dec): string {
  const m = ms.div(MIN).toNumber();
  return m < 90 ? `about ${Math.max(1, Math.round(m))} min` : `about ${(m / 60).toFixed(1)} h`;
}

function reachText(reach: Reach, liq: Dec): string {
  switch (reach.kind) {
    case "outside-bounds":
      return `Your liquidation price, ${usd(liq)}, is outside the bounds: the closed-market price cannot reach it, whatever the book does.`;
    case "pulled-away":
      return `The book is pulling the price away from your liquidation price, ${usd(liq)}.`;
    case "falls-short":
      return `The pull stops short of your liquidation price, ${usd(liq)}: if the book holds, the price levels off before it.`;
    case "reaches":
      return `Scenario: if the book stayed exactly as it is, Phoenix's price would reach your liquidation price, ${usd(liq)}, in ${minutes(reach.afterMs)}. Books change, so this is a measure of how close the pull is, not a prediction of when.`;
  }
}

/** Where Phoenix's own order book is pulling the closed-market price, from its documented formula. */
export function PricePull({ source, summary, oracleUsd, book, position }: Props) {
  const head = (
    <>
      <p className="eyebrow">
        Weekend price <Label kind={source} /> <Label kind="MODELLED" />
      </p>
      <h2 id="pull-title">Where Phoenix&apos;s order book is pulling {summary.symbol}</h2>
    </>
  );
  if (book.status === "loading" || book.status === "off")
    return (
      <section className="card" aria-labelledby="pull-title">
        {head}
        <p className="muted">Reading Phoenix&apos;s order book…</p>
      </section>
    );
  if (book.status === "error")
    return (
      <section className="card" aria-labelledby="pull-title">
        {head}
        <p className="muted">Phoenix&apos;s order book did not answer; this part needs it live.</p>
      </section>
    );

  const band = { minUsd: summary.bandMinUsd, maxUsd: summary.bandMaxUsd };
  const pull = pricePull(book.book, oracleUsd, band, IMPACT, HORIZONS);
  const flat = pull.pullFraction.abs().lt("0.0001");
  const up = pull.pullFraction.gt(0);
  const liq = position?.liquidationUsd ?? null;
  const reach = position && liq ? reachOf(pull, position.side, liq, band, IMPACT) : null;

  // A horizontal scale of the bounds with the price now, the pull and the liquidation price.
  const lo = summary.bandMinUsd;
  const span = summary.bandMaxUsd.minus(lo);
  const x = (v: Dec) =>
    PAD + Dec.min(Dec.max(v.minus(lo).div(span), 0), 1).toNumber() * (W - 2 * PAD);
  const now = x(pull.oracleUsd);
  const tested = IMPACT.horizons.filter((h) => h.n > 0 && h.horizonMs <= Math.max(...HORIZONS));
  const to = x(pull.boundedTargetUsd);

  return (
    <section className="card" aria-labelledby="pull-title">
      {head}
      <p className="lede">
        {flat
          ? `Phoenix's order book is not pulling ${summary.symbol} either way: its $1,000 buy and sell prices sit around the current price.`
          : `Phoenix's order book is pulling ${summary.symbol} ${up ? "up" : "down"} toward ${usd(pull.boundedTargetUsd)} (${pct(pull.boundedTargetUsd.div(pull.oracleUsd).minus(1))}).`}
      </p>

      <svg
        className="pull-scale"
        viewBox={`0 0 ${W} 54`}
        role="img"
        aria-label={`Bounds ${usd(summary.bandMinUsd)} to ${usd(summary.bandMaxUsd)}; price now ${usd(pull.oracleUsd)}; pulled toward ${usd(pull.boundedTargetUsd)}.`}
      >
        <rect x={PAD} y={20} width={W - 2 * PAD} height={12} rx={6} className="pull-band" />
        {liq && liq.gte(summary.bandMinUsd) && liq.lte(summary.bandMaxUsd) && (
          <g>
            <line x1={x(liq)} x2={x(liq)} y1={14} y2={38} className="pull-liq" />
            <text x={x(liq)} y={50} textAnchor="middle" className="pull-tick">
              liquidation
            </text>
          </g>
        )}
        {!flat && (
          <line
            x1={now}
            x2={to}
            y1={26}
            y2={26}
            className="pull-arrow"
            markerEnd="url(#pull-head)"
          />
        )}
        <defs>
          <marker id="pull-head" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 z" className="pull-head" />
          </marker>
        </defs>
        <circle cx={now} cy={26} r={6} className="pull-now" />
        <text x={PAD} y={12} className="pull-tick">
          {usd(summary.bandMinUsd)}
        </text>
        <text x={W - PAD} y={12} textAnchor="end" className="pull-tick">
          {usd(summary.bandMaxUsd)}
        </text>
      </svg>

      <div className="facts">
        <div className="fact">
          <div className="k">
            Phoenix&apos;s price {source === "LIVE" ? "now" : "then"} <Label kind={source} />
          </div>
          <div className="v">{usd(pull.oracleUsd)}</div>
        </div>
        {pull.projections.map((p) => (
          <div className="fact" key={p.afterMs}>
            <div className="k">
              Scenario: in {p.afterMs / MIN} min, book unchanged <Label kind="MODELLED" />
            </div>
            <div className="v">{usd(p.priceUsd)}</div>
          </div>
        ))}
      </div>

      {reach && liq && <p style={{ margin: "14px 0 0" }}>{reachText(reach, liq)}</p>}

      <p className="small muted" style={{ margin: "14px 0 0" }}>
        Phoenix sets this price from a ${IMPACT.notionalUsd.toLocaleString("en-US")} trade on its
        own book. Right now the best bid holds {pull.bestBidUsd ? usd(pull.bestBidUsd) : "nothing"}{" "}
        and the best ask {pull.bestAskUsd ? usd(pull.bestAskUsd) : "nothing"}, so a handful of
        quotes decide which way the weekend price moves.
        {pull.thinSide
          ? ` The ${pull.thinSide === "both" ? "book is" : `${pull.thinSide} are`} too thin for that trade and add${pull.thinSide === "both" ? "s" : ""} no pull.`
          : ""}
      </p>
      <p className="small faint" style={{ margin: "8px 0 0" }}>
        Phoenix&apos;s{" "}
        <a href={IMPACT.docsUrl} rel="noreferrer">
          documented impact pricing
        </a>{" "}
        at the speed we measured: a {Math.round(IMPACT.timeConstantMs / MIN)}-minute time constant,
        where Phoenix documents {Math.round(IMPACT.documentedTimeConstantMs / MIN)} minutes as its
        default. Over {IMPACT.measured.steps.toLocaleString("en-US")} short recorded steps, each
        from one reading of the book to the next, the formula&apos;s moves correlate{" "}
        {IMPACT.measured.correlation.toFixed(2)} with what happened (
        <a href={STUDY_URL} rel="noreferrer">
          the study
        </a>
        ).
      </p>
      <p className="small faint" style={{ margin: "8px 0 0" }}>
        {tested.length === 0
          ? "Not yet tested over 30 or 60 minutes: the recording behind the measured speed is too short. Read the scenario as the direction and strength of the pull only."
          : `Tested against what happened next: ${tested
              .map(
                (h) =>
                  `over ${h.horizonMs / MIN} min (${h.n.toLocaleString("en-US")} cases) the scenario missed by ${pct(new Dec(h.modelMaeFraction ?? 0))} on average, against ${pct(new Dec(h.holdMaeFraction ?? 0))} for assuming no change`,
              )
              .join("; ")}. A scenario, not a forecast.`}
      </p>
    </section>
  );
}
