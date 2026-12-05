import { Dec, toDec, type DecimalInput } from "./decimal.js";

export type Side = "long" | "short";

export interface LeverageTier {
  readonly maxLeverage: DecimalInput;
  /** Largest position, in base lots, this tier applies to (inclusive). */
  readonly maxSizeBaseLots: DecimalInput;
}

/** Venue risk parameters for one market, as published by the venue. */
export interface MarketRiskParams {
  /** One base unit is 10^baseLotsDecimals lots (may be negative). */
  readonly baseLotsDecimals: number;
  /** Tiers in ascending size order. */
  readonly leverageTiers: readonly LeverageTier[];
  /** Maintenance margin as a fraction of initial margin (Phoenix: maintenanceBps / 10 000). */
  readonly maintenanceFraction: DecimalInput;
}

export interface PositionInput {
  readonly side: Side;
  readonly entryPriceUsd: DecimalInput;
  /** Absolute size in base units (e.g. shares), always positive. */
  readonly sizeBase: DecimalInput;
  /** Collateral backing only this position, in USD. */
  readonly collateralUsd: DecimalInput;
}

export interface ResolvedTier {
  readonly maxLeverage: Dec;
  readonly maxSizeBaseLots: Dec;
}

function positive(value: DecimalInput, name: string): Dec {
  const parsed = toDec(value, name);
  if (parsed.lte(0)) throw new RangeError(`${name} must be greater than zero`);
  return parsed;
}

/** The leverage tier that applies to a position of this size. */
export function tierForSize(params: MarketRiskParams, sizeBase: DecimalInput): ResolvedTier {
  const sizeLots = positive(sizeBase, "sizeBase").times(new Dec(10).pow(params.baseLotsDecimals));
  for (const tier of params.leverageTiers) {
    const maxSizeBaseLots = toDec(tier.maxSizeBaseLots, "maxSizeBaseLots");
    if (sizeLots.lte(maxSizeBaseLots)) {
      return { maxLeverage: positive(tier.maxLeverage, "maxLeverage"), maxSizeBaseLots };
    }
  }
  throw new RangeError("Position is larger than the market's largest leverage tier");
}

/**
 * Mark price at which this position alone becomes liquidatable, following
 * Phoenix's documented single-position estimate:
 *
 *   C + q (P − P_entry) = f · |q| · P / L
 *
 * where L is the max leverage of the tier for this size and f the
 * maintenance fraction. Solving for P:
 *
 *   long:  P = (P_entry − C/q) / (1 − f/L)
 *   short: P = (P_entry + C/q) / (1 + f/L)
 *
 * Returns null when no positive price exists (a long backed by at least its
 * full notional cannot be liquidated by price alone).
 */
export function liquidationPrice(position: PositionInput, params: MarketRiskParams): Dec | null {
  const entry = positive(position.entryPriceUsd, "entryPriceUsd");
  const size = positive(position.sizeBase, "sizeBase");
  const collateral = toDec(position.collateralUsd, "collateralUsd");
  if (collateral.lt(0)) throw new RangeError("collateralUsd must not be negative");

  const maintenance = toDec(params.maintenanceFraction, "maintenanceFraction");
  const { maxLeverage } = tierForSize(params, size);
  const maintenancePerUnit = maintenance.div(maxLeverage);
  const collateralPerUnit = collateral.div(size);

  if (position.side === "long") {
    const numerator = entry.minus(collateralPerUnit);
    const denominator = new Dec(1).minus(maintenancePerUnit);
    if (numerator.lte(0) || denominator.lte(0)) return null;
    return numerator.div(denominator);
  }
  return entry.plus(collateralPerUnit).div(new Dec(1).plus(maintenancePerUnit));
}

/** Collateral that opens a position at the given effective leverage (notional / collateral). */
export function collateralForLeverage(
  entryPriceUsd: DecimalInput,
  sizeBase: DecimalInput,
  leverage: DecimalInput,
): Dec {
  const notional = positive(entryPriceUsd, "entryPriceUsd").times(positive(sizeBase, "sizeBase"));
  return notional.div(positive(leverage, "leverage"));
}
