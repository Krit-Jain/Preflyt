import { Dec, toDec, type DecimalInput } from "./decimal.js";
import type { Side } from "./liquidation.js";

/**
 * What a closed period means for a position, given that the venue keeps the
 * mark price within ±boundFraction of the last external price until reopen.
 */
export type ClosureExposure =
  /** The adverse band edge reaches the liquidation price: the venue's own book can liquidate it. */
  | "EXPOSED_DURING_CLOSURE"
  /** The band cannot reach it; only the reopen snap to the external price can. */
  | "EXPOSED_AT_REOPEN_ONLY"
  /** The liquidation price is at or past the reference already. */
  | "ALREADY_LIQUIDATABLE"
  /** No liquidation price exists (e.g. a long backed by its full notional). */
  | "NOT_LIQUIDATABLE_BY_PRICE";

export interface ClosureInput {
  readonly side: Side;
  readonly liquidationPriceUsd: DecimalInput | null;
  /** The band centre: the last external price before the closed period. */
  readonly referencePriceUsd: DecimalInput;
  readonly boundFraction: DecimalInput;
}

export interface ClosureAssessment {
  readonly exposure: ClosureExposure;
  /** Adverse move from the reference to liquidation, as a fraction; null without a liquidation price. */
  readonly adverseDistanceFraction: Dec | null;
  readonly bandMinUsd: Dec;
  readonly bandMaxUsd: Dec;
  /** The band edge on the losing side: lower for longs, upper for shorts. */
  readonly adverseBandEdgeUsd: Dec;
}

function boundIn01(value: DecimalInput): Dec {
  const bound = toDec(value, "boundFraction");
  if (bound.lt(0) || bound.gte(1)) throw new RangeError("boundFraction must be in [0, 1)");
  return bound;
}

export function assessClosure(input: ClosureInput): ClosureAssessment {
  const reference = toDec(input.referencePriceUsd, "referencePriceUsd");
  if (reference.lte(0)) throw new RangeError("referencePriceUsd must be greater than zero");
  const bound = boundIn01(input.boundFraction);

  const bandMinUsd = reference.times(new Dec(1).minus(bound));
  const bandMaxUsd = reference.times(new Dec(1).plus(bound));
  const adverseBandEdgeUsd = input.side === "long" ? bandMinUsd : bandMaxUsd;
  const band = { bandMinUsd, bandMaxUsd, adverseBandEdgeUsd };

  if (input.liquidationPriceUsd === null) {
    return { exposure: "NOT_LIQUIDATABLE_BY_PRICE", adverseDistanceFraction: null, ...band };
  }
  const liquidation = toDec(input.liquidationPriceUsd, "liquidationPriceUsd");
  const adverseMove =
    input.side === "long" ? reference.minus(liquidation) : liquidation.minus(reference);
  const adverseDistanceFraction = adverseMove.div(reference);

  // Zero distance means no margin left at the reference: treat as breached.
  let exposure: ClosureExposure;
  if (adverseDistanceFraction.lte(0)) exposure = "ALREADY_LIQUIDATABLE";
  // On the edge counts as reachable: the book may trade at the bound itself.
  else if (adverseDistanceFraction.lte(bound)) exposure = "EXPOSED_DURING_CLOSURE";
  else exposure = "EXPOSED_AT_REOPEN_ONLY";

  return { exposure, adverseDistanceFraction, ...band };
}

export interface CrossoverParams {
  readonly boundFraction: DecimalInput;
  readonly maintenanceFraction: DecimalInput;
  readonly tierMaxLeverage: DecimalInput;
}

/**
 * Effective leverage (notional / collateral) above which a position entered
 * at the reference price can be liquidated during the closed period. From the
 * liquidation formula with C/q = P/ℓ, set the adverse distance equal to b:
 *
 *   long:  1/ℓ = 1 − (1 − b)(1 − f/L)
 *   short: 1/ℓ = (1 + b)(1 + f/L) − 1
 */
export function closureCrossoverLeverage(side: Side, params: CrossoverParams): Dec {
  const bound = boundIn01(params.boundFraction);
  const tierLeverage = toDec(params.tierMaxLeverage, "tierMaxLeverage");
  if (tierLeverage.lte(0)) throw new RangeError("tierMaxLeverage must be greater than zero");
  const maintenancePerUnit = toDec(params.maintenanceFraction, "maintenanceFraction").div(
    tierLeverage,
  );
  const one = new Dec(1);
  const inverse =
    side === "long"
      ? one.minus(one.minus(bound).times(one.minus(maintenancePerUnit)))
      : one.plus(bound).times(one.plus(maintenancePerUnit)).minus(one);
  return one.div(inverse);
}
