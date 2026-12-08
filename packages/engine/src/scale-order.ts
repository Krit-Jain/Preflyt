import { Dec } from "./decimal.js";

/**
 * The ladder of a scale order, as Phoenix's order form builds it.
 *
 * Follows `previewScaleOrder` in Phoenix's TypeScript SDK (@ellipsis-labs/rise
 * 0.13.0, MIT licence: src/scaleOrders.ts). A level's position t runs from 0 at
 * the lower price to 1 at the upper one. The price bias b (the form's "Price
 * distribution", −100% to +100%) warps t to t^(2^−b) when b ≥ 0 and to
 * 1 − (1 − t)^(2^−|b|) when b < 0, so a positive bias clusters levels toward the
 * upper price. Prices snap to the nearest tick, and levels on the same tick
 * merge. Every level gets the minimum size, and the rest of the size is shared
 * by the weight 1 + s(2t − 1), where s is the size bias (the form's "Amount
 * distribution"), floored to whole lots with the remainder going to the
 * heaviest levels.
 */

export interface ScaleOrderInput {
  readonly lowerUsd: Dec;
  readonly upperUsd: Dec;
  readonly orderCount: number;
  /** −1 to 1 (−100% to +100%). */
  readonly priceBias: number;
  readonly sizeBias: number;
  readonly totalBaseLots: number;
  readonly baseLotsDecimals: number;
  /** The market's price step in dollars. */
  readonly tickUsd: Dec;
  readonly minBaseLotsPerOrder?: number;
}

export interface ScaleLevel {
  readonly priceUsd: Dec;
  readonly sizeBaseLots: number;
  readonly sizeBase: Dec;
}

export interface ScaleOrderPreview {
  readonly levels: readonly ScaleLevel[];
  /** The size could not give every requested order its minimum. */
  readonly reducedForSize: boolean;
  /** Some levels landed on the same tick and were merged. */
  readonly mergedLevels: boolean;
}

/** Phoenix's form needs at least two orders in a ladder. */
const MIN_ORDERS = 2;

const clampBias = (bias: number) => (Number.isFinite(bias) ? Math.max(-1, Math.min(1, bias)) : 0);

/** Floors each weighted share and hands the remainder to the heaviest levels, as the SDK does. */
function allocate(weights: readonly number[], total: number): number[] {
  const sum = weights.reduce((a, w) => a + w, 0);
  const effective = sum > 0 ? weights : weights.map(() => 1);
  const effectiveSum = sum > 0 ? sum : weights.length;
  const sizes = effective.map((w) => Math.floor((total * w) / effectiveSum));
  let remainder = total - sizes.reduce((a, s) => a + s, 0);
  const heaviest = effective
    .map((w, i) => ({ w, i }))
    .sort((a, b) => b.w - a.w)
    .map((e) => e.i);
  for (let cursor = 0; remainder > 0 && heaviest.length > 0; cursor += 1) {
    const index = heaviest[cursor % heaviest.length] as number;
    sizes[index] = (sizes[index] ?? 0) + 1;
    remainder -= 1;
  }
  return sizes;
}

const EMPTY: ScaleOrderPreview = { levels: [], reducedForSize: false, mergedLevels: false };

export function scaleOrderLevels(input: ScaleOrderInput): ScaleOrderPreview {
  const { lowerUsd, upperUsd, tickUsd } = input;
  const total = Math.max(0, Math.floor(input.totalBaseLots));
  const minPerOrder = Math.max(1, Math.floor(input.minBaseLotsPerOrder ?? 1));
  if (!lowerUsd.gt(0) || !upperUsd.gt(lowerUsd) || !tickUsd.gt(0) || total <= 0) return EMPTY;

  const maxForSize = Math.floor(total / minPerOrder);
  const requested = Math.max(MIN_ORDERS, Math.floor(input.orderCount));
  const count = Math.min(requested, maxForSize);
  if (count < MIN_ORDERS) return EMPTY;

  const priceBias = clampBias(input.priceBias);
  const sizeBias = clampBias(input.sizeBias);
  const exponent = Math.pow(2, -Math.abs(priceBias));
  // The level's raw price is computed in binary floating point, as Phoenix's form does: on an
  // exact half tick that decides which way it snaps (21.06 + 0.37 × 0.5 is 21.2449… there).
  const lower = lowerUsd.toNumber();
  const span = upperUsd.toNumber() - lower;
  const merged: { priceUsd: Dec; weight: number }[] = [];
  let mergedLevels = false;
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    const warped = priceBias >= 0 ? Math.pow(t, exponent) : 1 - Math.pow(1 - t, exponent);
    const raw = new Dec(lower + span * warped);
    const priceUsd = raw.div(tickUsd).toDecimalPlaces(0, Dec.ROUND_HALF_UP).times(tickUsd);
    const weight = Math.max(0, 1 + sizeBias * (2 * t - 1));
    const last = merged.at(-1);
    if (last && last.priceUsd.eq(priceUsd)) {
      last.weight += weight;
      mergedLevels = true;
    } else merged.push({ priceUsd, weight });
  }
  if (merged.length < MIN_ORDERS) return EMPTY;

  const shares = allocate(
    merged.map((l) => l.weight),
    total - merged.length * minPerOrder,
  );
  const unit = new Dec(10).pow(input.baseLotsDecimals);
  return {
    levels: merged.map((l, i) => {
      const sizeBaseLots = minPerOrder + (shares[i] ?? 0);
      return { priceUsd: l.priceUsd, sizeBaseLots, sizeBase: new Dec(sizeBaseLots).div(unit) };
    }),
    reducedForSize: count < requested,
    mergedLevels,
  };
}
