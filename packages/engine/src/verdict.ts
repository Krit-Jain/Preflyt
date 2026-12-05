import { DateTime } from "luxon";
import { toDec, type Dec, type DecimalInput } from "./decimal.js";
import {
  assessClosure,
  closureCrossoverLeverage,
  type ClosureAssessment,
  type ClosureExposure,
} from "./exposure.js";
import {
  liquidationPrice,
  tierForSize,
  type MarketRiskParams,
  type PositionInput,
} from "./liquidation.js";
import {
  closedPeriodFor,
  regimeAt,
  type ClosedPeriod,
  type RegimeState,
  type SessionCalendar,
} from "./session.js";

export interface EarningsDate {
  /** Local date in the calendar's zone, YYYY-MM-DD. */
  readonly date: string;
  /** Venue's timing code, e.g. "amc" (after market close) or "bmo"; null if unknown. */
  readonly time: string | null;
}

export interface MarketContext {
  readonly symbol: string;
  readonly calendar: SessionCalendar;
  readonly risk: MarketRiskParams;
  /** Closed-period band half-width as a fraction of the reference price. */
  readonly boundFraction: DecimalInput;
  /** Band centre: the last external price (closed) or the current reference (open). */
  readonly referencePriceUsd: DecimalInput;
  readonly earningsDates: readonly EarningsDate[];
}

export interface EvaluatedPosition extends PositionInput {
  /** A venue-reported liquidation price; when set, the model is not used. */
  readonly liquidationPriceUsd?: DecimalInput | null;
}

export type Headline = "EXPOSED_CONTINUOUS" | "UNSCHEDULED" | ClosureExposure;

export interface PositionVerdict {
  readonly evaluatedAt: Date;
  readonly regime: RegimeState;
  /** The current closed period if closed, else the next one. */
  readonly closedPeriod: ClosedPeriod;
  readonly liquidationPriceUsd: Dec | null;
  readonly liquidationSource: "MODELLED" | "SUPPLIED";
  readonly closure: ClosureAssessment;
  readonly headline: Headline;
  /** Notional / collateral at entry; null when collateral is zero. */
  readonly effectiveLeverage: Dec | null;
  readonly crossoverLeverage: Dec;
  readonly nextEarnings: (EarningsDate & { readonly isWithinNextDay: boolean }) | null;
}

function headlineFor(regime: RegimeState, closure: ClosureAssessment): Headline {
  if (closure.exposure === "ALREADY_LIQUIDATABLE") return "ALREADY_LIQUIDATABLE";
  if (regime.regime === "CLOSED") return closure.exposure;
  if (regime.regime === "EXTERNAL") return "EXPOSED_CONTINUOUS";
  return "UNSCHEDULED";
}

function nextEarnings(
  dates: readonly EarningsDate[],
  at: Date,
  timeZone: string,
): PositionVerdict["nextEarnings"] {
  const today = DateTime.fromJSDate(at, { zone: timeZone }).startOf("day");
  const todayIso = today.toISODate() ?? "";
  const tomorrowIso = today.plus({ days: 1 }).toISODate() ?? "";
  const upcoming = dates
    .filter((d) => d.date >= todayIso)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!upcoming) return null;
  return { ...upcoming, isWithinNextDay: upcoming.date <= tomorrowIso };
}

export function evaluatePosition(
  position: EvaluatedPosition,
  market: MarketContext,
  at: Date,
): PositionVerdict {
  const supplied = position.liquidationPriceUsd;
  const hasSupplied = supplied !== undefined && supplied !== null;
  const liquidationPriceUsd = hasSupplied
    ? toDec(supplied, "liquidationPriceUsd")
    : liquidationPrice(position, market.risk);

  const regime = regimeAt(market.calendar, at);
  const closure = assessClosure({
    side: position.side,
    liquidationPriceUsd,
    referencePriceUsd: market.referencePriceUsd,
    boundFraction: market.boundFraction,
  });

  const collateral = toDec(position.collateralUsd, "collateralUsd");
  const notional = toDec(position.entryPriceUsd, "entryPriceUsd").times(
    toDec(position.sizeBase, "sizeBase"),
  );
  const tier = tierForSize(market.risk, position.sizeBase);

  return {
    evaluatedAt: at,
    regime,
    closedPeriod: closedPeriodFor(market.calendar, at),
    liquidationPriceUsd,
    liquidationSource: hasSupplied ? "SUPPLIED" : "MODELLED",
    closure,
    headline: headlineFor(regime, closure),
    effectiveLeverage: collateral.gt(0) ? notional.div(collateral) : null,
    crossoverLeverage: closureCrossoverLeverage(position.side, {
      boundFraction: market.boundFraction,
      maintenanceFraction: market.risk.maintenanceFraction,
      tierMaxLeverage: tier.maxLeverage,
    }),
    nextEarnings: nextEarnings(market.earningsDates, at, market.calendar.timeZone),
  };
}
