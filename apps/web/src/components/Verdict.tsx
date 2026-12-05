import type { ClosureExposure } from "@preflyt/engine";
import type { CheckResult } from "../model/check.js";
import { etTime, leverage, pct, usd } from "../model/format.js";
import type { MarketSummary } from "../model/market.js";
import { BandChart } from "./BandChart.js";
import { Label } from "./Label.js";

type Tone = "critical" | "warning" | "good";

const HEADLINES: Record<ClosureExposure, { tone: Tone; icon: string; text: string }> = {
  EXPOSED_DURING_CLOSURE: {
    tone: "critical",
    icon: "!",
    text: "Can be liquidated while the market is closed",
  },
  EXPOSED_AT_REOPEN_ONLY: {
    tone: "warning",
    icon: "↻",
    text: "Can be liquidated only at the reopen",
  },
  ALREADY_LIQUIDATABLE: { tone: "critical", icon: "!", text: "Already at its liquidation price" },
  NOT_LIQUIDATABLE_BY_PRICE: { tone: "good", icon: "✓", text: "Cannot be liquidated by price" },
};

function earningsTiming(code: string | null): string {
  if (code === "amc") return " after the close";
  if (code === "bmo") return " before the open";
  return "";
}

interface Props {
  readonly result: CheckResult;
  readonly summary: MarketSummary;
}

export function Verdict({ result, summary }: Props) {
  const { verdict, liquidationLabel, position } = result;
  const { closure } = verdict;
  const head = HEADLINES[closure.exposure];
  const closed = verdict.regime.regime === "CLOSED";
  const liq = verdict.liquidationPriceUsd;
  const when = closed
    ? "This closure"
    : `When the market next closes (${etTime(verdict.closedPeriod.startUtc)})`;
  const bounds = `${usd(closure.bandMinUsd)} to ${usd(closure.bandMaxUsd)}`;

  let explanation: string;
  if (closure.exposure === "EXPOSED_DURING_CLOSURE" && liq)
    explanation = `The liquidation price, ${usd(liq)}, is inside the bounds (${bounds}). Phoenix's own order book can move the mark there before the stock market reopens, at a time when the stock itself cannot be traded to hedge.`;
  else if (closure.exposure === "EXPOSED_AT_REOPEN_ONLY" && liq && closure.adverseDistanceFraction)
    explanation = `The liquidation price, ${usd(liq)}, is outside the bounds (${bounds}), so the closed-market mark cannot reach it. At the reopen the price moves to the real market at once: a move of ${pct(closure.adverseDistanceFraction)} or more against the position would liquidate it.`;
  else if (closure.exposure === "ALREADY_LIQUIDATABLE")
    explanation = `At ${usd(summary.referenceUsd)}, the position has no margin left above Phoenix's maintenance requirement.`;
  else explanation = "A long backed by its full value has no liquidation price.";

  return (
    <section className={`panel verdict ${head.tone}`} aria-labelledby="verdict-title">
      <p className="small muted" style={{ margin: 0 }}>
        {when}
      </p>
      <h2 className="headline" id="verdict-title">
        <span className={`status-icon ${head.tone}`} aria-hidden="true">
          {head.icon}
        </span>
        {head.text}
      </h2>
      <p style={{ margin: "0 0 14px" }}>{explanation}</p>

      <BandChart result={result} summary={summary} />

      <div className="facts" style={{ marginTop: 14 }}>
        <div className="fact">
          <div className="k">
            Liquidation price
            <Label kind={liquidationLabel} />
          </div>
          <div className="v num">{liq ? usd(liq) : "None"}</div>
          <div className="small muted">
            {liquidationLabel === "MODELLED"
              ? "From Phoenix's margin rules, as if this were the account's only position."
              : "Phoenix's own estimate for the whole account."}
          </div>
        </div>
        <div className="fact">
          <div className="k">
            Distance from {closed ? "last real-market price" : "mark"}
            <Label kind={liquidationLabel} />
          </div>
          <div className="v num">
            {closure.adverseDistanceFraction ? pct(closure.adverseDistanceFraction) : "–"}
          </div>
          <div className="small muted">Bounds allow ±{pct(summary.boundFraction)}.</div>
        </div>
        {verdict.effectiveLeverage && (
          <div className="fact">
            <div className="k">
              Your leverage
              <Label kind="MODELLED" />
            </div>
            <div className="v num">{leverage(verdict.effectiveLeverage)}</div>
          </div>
        )}
        <div className="fact">
          <div className="k">
            Crossover leverage
            <Label kind="MODELLED" />
          </div>
          <div className="v num">{leverage(verdict.crossoverLeverage)}</div>
          <div className="small muted">
            Above this leverage, a new {position.side} at the last real-market price has its
            liquidation inside the bounds.
          </div>
        </div>
      </div>
      {verdict.nextEarnings && (
        <p className="small muted" style={{ margin: "14px 0 0" }}>
          Next earnings: {verdict.nextEarnings.date}
          {earningsTiming(verdict.nextEarnings.time)}
          {verdict.nextEarnings.isWithinNextDay ? ", within a day." : "."}
        </p>
      )}
    </section>
  );
}
