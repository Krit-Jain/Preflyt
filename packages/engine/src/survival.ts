import type { ClosureObservation } from "./closures.js";
import { Dec, toDec, type DecimalInput } from "./decimal.js";
import type { Side } from "./liquidation.js";

export interface LeverageRisk {
  readonly maintenanceFraction: DecimalInput;
  readonly tierMaxLeverage: DecimalInput;
}

/**
 * Adverse move from entry to liquidation for a position entered at the
 * reference price with effective leverage ℓ (see liquidation.ts):
 *
 *   long:  d = 1 − (1 − 1/ℓ) / (1 − f/L)
 *   short: d = (1 + 1/ℓ) / (1 + f/L) − 1
 */
export function adverseDistanceAtLeverage(
  side: Side,
  leverage: DecimalInput,
  risk: LeverageRisk,
): Dec {
  const l = toDec(leverage, "leverage");
  if (l.lte(0)) throw new RangeError("leverage must be greater than zero");
  const one = new Dec(1);
  const perUnit = toDec(risk.maintenanceFraction, "maintenanceFraction").div(
    toDec(risk.tierMaxLeverage, "tierMaxLeverage"),
  );
  const inverse = one.div(l);
  return side === "long"
    ? one.minus(one.minus(inverse).div(one.minus(perUnit)))
    : one.plus(inverse).div(one.plus(perUnit)).minus(one);
}

export interface CrossingCount {
  readonly sampleSize: number;
  /** The mark reached the liquidation price while the market was closed. */
  readonly duringClosure: number;
  /** Not reached while closed, but the reopen move reached it. */
  readonly atReopenOnly: number;
  readonly total: number;
  readonly fromUtc: Date | null;
  readonly toUtc: Date | null;
  /** False below the minimum sample size; the UI then shows "insufficient history". */
  readonly isSufficient: boolean;
}

/** Of the past closures, how many would have crossed an adverse distance, and through which channel. */
export function countCrossings(
  side: Side,
  adverseDistance: Dec,
  history: readonly ClosureObservation[],
  minSampleSize = 20,
): CrossingCount {
  let duringClosure = 0;
  let atReopenOnly = 0;
  for (const o of history) {
    const inClosure = side === "long" ? o.maxDownFraction : o.maxUpFraction;
    const atReopen = side === "long" ? o.gapFraction.neg() : o.gapFraction;
    if (inClosure.gte(adverseDistance)) duringClosure += 1;
    else if (atReopen.gte(adverseDistance)) atReopenOnly += 1;
  }
  const starts = history.map((o) => o.startUtc.getTime());
  const reopens = history.map((o) => o.reopenUtc.getTime());
  return {
    sampleSize: history.length,
    duringClosure,
    atReopenOnly,
    total: duringClosure + atReopenOnly,
    fromUtc: history.length > 0 ? new Date(Math.min(...starts)) : null,
    toUtc: history.length > 0 ? new Date(Math.max(...reopens)) : null,
    isSufficient: history.length >= minSampleSize,
  };
}

export interface SurvivableOptions extends LeverageRisk {
  /** Leverage values a trader can choose, in any order. */
  readonly leverageGrid: readonly DecimalInput[];
  /** Shares of past closures that must not have crossed, e.g. "0.9", "0.95", "0.99". */
  readonly keepFractions: readonly DecimalInput[];
}

export interface SurvivableLeverage {
  readonly keepFraction: Dec;
  /** Highest grid leverage whose crossings stay within 1 − keepFraction; null if none or no history. */
  readonly leverage: Dec | null;
}

export function survivableLeverage(
  side: Side,
  history: readonly ClosureObservation[],
  options: SurvivableOptions,
): SurvivableLeverage[] {
  const grid = options.leverageGrid
    .map((l) => toDec(l, "leverageGrid"))
    .sort((a, b) => a.comparedTo(b));
  const totals = grid.map(
    (leverage) =>
      countCrossings(side, adverseDistanceAtLeverage(side, leverage, options), history).total,
  );

  return options.keepFractions.map((raw) => {
    const keepFraction = toDec(raw, "keepFraction");
    if (history.length === 0) return { keepFraction, leverage: null };
    const allowed = new Dec(1).minus(keepFraction).times(history.length);
    let leverage: Dec | null = null;
    grid.forEach((l, i) => {
      const total = totals[i];
      if (total !== undefined && allowed.gte(total)) leverage = l;
    });
    return { keepFraction, leverage };
  });
}

/** Whole-number leverage choices from 1x to the venue's maximum. */
export function integerLeverageGrid(maxLeverage: DecimalInput): Dec[] {
  const max = toDec(maxLeverage, "maxLeverage").floor().toNumber();
  return Array.from({ length: Math.max(0, max) }, (_, i) => new Dec(i + 1));
}
