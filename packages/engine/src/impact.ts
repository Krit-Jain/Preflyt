import { Dec, toDec, type DecimalInput } from "./decimal.js";

/** One price level: [price in USD, size in base units]. */
export type BookLevel = readonly [DecimalInput, DecimalInput];

export interface Book {
  /** Best first. */
  readonly bids: readonly BookLevel[];
  /** Best first. */
  readonly asks: readonly BookLevel[];
}

export interface ImpactTarget {
  /** Average price to sell the notional into the bids; null when they are too thin. */
  readonly bidFillUsd: Dec | null;
  /** Average price to buy the notional from the asks; null when they are too thin. */
  readonly askFillUsd: Dec | null;
  readonly impactUsd: Dec;
  /** previous + impact: where the closed-market price is being pulled. */
  readonly targetUsd: Dec;
}

/** Average execution price for `notionalUsd` against levels, best first. */
export function averageFill(levels: readonly BookLevel[], notionalUsd: Dec): Dec | null {
  let leftUsd = notionalUsd;
  let base = new Dec(0);
  for (const [priceInput, sizeInput] of levels) {
    const price = toDec(priceInput, "price");
    const levelUsd = price.times(toDec(sizeInput, "size"));
    const takeUsd = Dec.min(levelUsd, leftUsd);
    base = base.plus(takeUsd.div(price));
    leftUsd = leftUsd.minus(takeUsd);
    if (leftUsd.lte(0)) return notionalUsd.div(base);
  }
  return null;
}

/**
 * Phoenix's book impact for real-world-asset perps while the external market is
 * closed (docs.phoenix.trade, Impact Pricing):
 *
 *   P_impact = max(P_bid − S, 0) − max(S − P_ask, 0),   P_target = S + P_impact
 *
 * where S is the previous oracle price and P_bid, P_ask the average prices to
 * sell and buy the configured notional. A side too thin for the notional adds 0.
 */
export function impactTarget(
  book: Book,
  previousUsd: DecimalInput,
  notionalUsd: DecimalInput,
): ImpactTarget {
  const s = toDec(previousUsd, "previousUsd");
  const notional = toDec(notionalUsd, "notionalUsd");
  if (notional.lte(0)) throw new RangeError("notionalUsd must be greater than zero");
  const bidFillUsd = averageFill(book.bids, notional);
  const askFillUsd = averageFill(book.asks, notional);
  const zero = new Dec(0);
  const up = bidFillUsd ? Dec.max(bidFillUsd.minus(s), zero) : zero;
  const down = askFillUsd ? Dec.max(s.minus(askFillUsd), zero) : zero;
  const impactUsd = up.minus(down);
  return { bidFillUsd, askFillUsd, impactUsd, targetUsd: s.plus(impactUsd) };
}

/** A continuous-time EMA step: the price after `elapsedMs` of being pulled toward `targetUsd`. */
export function emaToward(
  currentUsd: DecimalInput,
  targetUsd: DecimalInput,
  elapsedMs: DecimalInput,
  timeConstantMs: DecimalInput,
): Dec {
  const current = toDec(currentUsd, "currentUsd");
  const target = toDec(targetUsd, "targetUsd");
  const tau = toDec(timeConstantMs, "timeConstantMs");
  const elapsed = toDec(elapsedMs, "elapsedMs");
  if (tau.lte(0)) throw new RangeError("timeConstantMs must be greater than zero");
  if (elapsed.lt(0)) throw new RangeError("elapsedMs must not be negative");
  const weight = new Dec(1).minus(elapsed.neg().div(tau).exp());
  return current.plus(target.minus(current).times(weight));
}

/**
 * How long a price pulled toward a fixed target takes to reach `levelUsd`:
 * t = τ · ln((target − current) / (target − level)). Zero when it is already
 * there; null when the target never gets it there.
 */
export function timeToReach(
  currentUsd: DecimalInput,
  targetUsd: DecimalInput,
  levelUsd: DecimalInput,
  timeConstantMs: DecimalInput,
): Dec | null {
  const current = toDec(currentUsd, "currentUsd");
  const target = toDec(targetUsd, "targetUsd");
  const level = toDec(levelUsd, "levelUsd");
  const tau = toDec(timeConstantMs, "timeConstantMs");
  if (tau.lte(0)) throw new RangeError("timeConstantMs must be greater than zero");
  const towardLevel = level.minus(current);
  if (towardLevel.isZero()) return new Dec(0);
  const towardTarget = target.minus(current);
  // The target must lie at or beyond the level, in the same direction.
  if (towardTarget.isZero() || towardTarget.isNeg() !== towardLevel.isNeg()) return null;
  if (towardTarget.abs().lte(towardLevel.abs())) return null;
  return tau.times(towardTarget.div(target.minus(level)).ln());
}
