import { Dec } from "./decimal.js";

/**
 * Phoenix's margin for one market at any price, resting orders included, and the
 * liquidation price it implies for a cross-margined account.
 *
 * Follows the liquidation predicate of Phoenix's own TypeScript SDK
 * (@ellipsis-labs/rise 0.13.0, MIT licence: src/margin/liquidation.ts,
 * `initialMarginForAssetAtTicks` and `isLiquidatableAtTicks`). Phoenix reports a
 * per-order sum as `limitOrderMargin`, but decides liquidation with this
 * aggregate form: the position's margin, plus the larger of the bid side's and
 * the ask side's margin increase, plus the loss of any order that would fill
 * against the account at that price. Amounts here are in dollars rather than
 * quote lots, so Phoenix's rounding to the micro-dollar is not reproduced.
 *
 * One difference from the SDK's helper: the SDK reserves fill loss only for
 * orders already crossing the current mark, but the liquidation prices
 * Phoenix's API reports count every order's loss once the price passes it.
 * The live accounts match the latter (docs/research/margin-model-check.md).
 */

export interface RestingOrder {
  readonly side: "bid" | "ask";
  readonly priceUsd: string;
  /** Unfilled size in base units. */
  readonly sizeBase: string;
  readonly reduceOnly: boolean;
}

export interface MarginTier {
  readonly maxLeverage: number;
  /** The largest position, in base units, this tier covers. */
  readonly maxSizeBase: string;
  /** Share of an order's margin increase that is charged, in bps (10 000 = all). */
  readonly limitOrderRiskFactorBps: number;
}

export interface MarketMarginInput {
  /** Signed position in base units: positive long, negative short. */
  readonly positionBase: Dec;
  readonly orders: readonly RestingOrder[];
  readonly tiers: readonly MarginTier[];
  /** The mark now, where the liquidation search starts. */
  readonly markUsd: Dec;
}

const BPS = 10_000;

/** Phoenix interpolates linearly between tier bounds above the first tier. */
function tierValue(
  tiers: readonly MarginTier[],
  size: Dec,
  pick: (t: MarginTier) => number,
  beyond: number,
): Dec {
  for (let i = 0; i < tiers.length; i += 1) {
    const tier = tiers[i] as MarginTier;
    const upper = new Dec(tier.maxSizeBase);
    if (size.lte(upper)) {
      if (i === 0) return new Dec(pick(tier));
      const prev = tiers[i - 1] as MarginTier;
      const lower = new Dec(prev.maxSizeBase);
      const span = upper.minus(lower);
      if (span.lte(0)) return new Dec(pick(tier));
      const t = size.minus(lower).div(span);
      return new Dec(pick(prev)).plus(new Dec(pick(tier) - pick(prev)).times(t));
    }
  }
  return new Dec(beyond);
}

const leverageAt = (tiers: readonly MarginTier[], size: Dec) =>
  tierValue(tiers, size, (t) => t.maxLeverage, 1);
const orderFactorAt = (tiers: readonly MarginTier[], size: Dec) =>
  tierValue(tiers, size, (t) => t.limitOrderRiskFactorBps, BPS).div(BPS);

interface OrderBook {
  readonly bids: Dec;
  readonly asks: Dec;
  readonly bidsAll: Dec;
  readonly asksAll: Dec;
  readonly highestBid: Dec | null;
  readonly lowestAsk: Dec | null;
}

/** Phoenix's aggregate of the account's orders in one market (`aggregateLimitOrderStateFromOrders`). */
function aggregate(input: MarketMarginInput): OrderBook {
  let bids = new Dec(0);
  let asks = new Dec(0);
  let roBids = new Dec(0);
  let roAsks = new Dec(0);
  let highest: Dec | null = null;
  let lowest: Dec | null = null;
  for (const o of input.orders) {
    const size = new Dec(o.sizeBase);
    const price = new Dec(o.priceUsd);
    if (o.side === "ask") {
      lowest = lowest === null ? price : Dec.min(lowest, price);
      if (o.reduceOnly) roAsks = roAsks.plus(size);
      else asks = asks.plus(size);
    } else {
      highest = highest === null ? price : Dec.max(highest, price);
      if (o.reduceOnly) roBids = roBids.plus(size);
      else bids = bids.plus(size);
    }
  }
  // Reduce-only orders only count on the side that closes the position, up to its size.
  const pos = input.positionBase;
  if (pos.gte(0)) {
    roAsks = Dec.min(roAsks, pos);
    roBids = new Dec(0);
  } else {
    roAsks = new Dec(0);
    roBids = Dec.min(roBids, pos.abs());
  }
  return {
    bids,
    asks,
    bidsAll: bids.plus(roBids),
    asksAll: asks.plus(roAsks),
    highestBid: highest,
    lowestAsk: lowest,
  };
}

function increase(
  input: MarketMarginInput,
  exposure: Dec,
  priceUsd: Dec,
  positionMargin: Dec,
): Dec {
  const margin = priceUsd.times(exposure).div(leverageAt(input.tiers, exposure));
  return Dec.max(margin.minus(positionMargin), 0).times(orderFactorAt(input.tiers, exposure));
}

/** Phoenix's initial margin for one market at `priceUsd`; maintenance is a fixed share of it. */
export function initialMarginAt(input: MarketMarginInput, priceUsd: Dec): Dec {
  const pos = input.positionBase;
  const size = pos.abs();
  const book = aggregate(input);
  const positionMargin = size.isZero()
    ? new Dec(0)
    : priceUsd.times(size).div(leverageAt(input.tiers, size));
  const bid =
    book.bids.gt(0) && book.bids.plus(pos).minus(size).gt(0)
      ? increase(input, pos.plus(book.bids).abs(), priceUsd, positionMargin)
      : new Dec(0);
  const ask =
    book.asks.gt(0) && book.asks.minus(pos).minus(size).gt(0)
      ? increase(input, pos.minus(book.asks).abs(), priceUsd, positionMargin)
      : new Dec(0);
  const bidLoss =
    book.bidsAll.gt(0) && book.highestBid?.gt(priceUsd)
      ? book.bidsAll.times(book.highestBid.minus(priceUsd))
      : new Dec(0);
  const askLoss =
    book.asksAll.gt(0) && book.lowestAsk?.lt(priceUsd)
      ? book.asksAll.times(priceUsd.minus(book.lowestAsk))
      : new Dec(0);
  return positionMargin.plus(Dec.max(bid, ask)).plus(Dec.max(bidLoss, askLoss));
}

export interface AccountAroundMarket {
  /** Phoenix's effective collateral and maintenance for the whole account now. */
  readonly effectiveCollateralUsd: Dec;
  /** The account's maintenance outside this market. */
  readonly otherMaintenanceUsd: Dec;
  readonly maintenanceFraction: Dec;
}

// Halving 80 times narrows even the short's million-fold bracket to far below a cent.
const STEPS = 80;
// A short's search ceiling. Phoenix searches up to a fixed maximum tick and reports
// prices above 100x the mark for well-collateralised shorts, so the ceiling is far out.
const SHORT_CEILING = 1_000_000;

/**
 * The price at which the account becomes liquidatable when only this market's
 * mark moves, found by bisection as Phoenix does. Positive unrealised PnL is
 * counted in full (every stock perp's `upnlBps` is 10 000); null when no price
 * in the adverse direction makes the account liquidatable.
 */
export function liquidationPriceWithOrders(
  account: AccountAroundMarket,
  market: MarketMarginInput,
): Dec | null {
  const pos = market.positionBase;
  if (pos.isZero()) return null;
  const liquidatable = (price: Dec) => {
    const equity = account.effectiveCollateralUsd.plus(pos.times(price.minus(market.markUsd)));
    if (equity.lt(0)) return true;
    const maintenance = initialMarginAt(market, price).times(account.maintenanceFraction);
    return equity.lt(account.otherMaintenanceUsd.plus(maintenance));
  };
  if (liquidatable(market.markUsd)) return market.markUsd;
  const long = pos.gt(0);
  const far = long ? new Dec(0) : market.markUsd.times(SHORT_CEILING);
  if (!liquidatable(far)) return null;
  let safe = market.markUsd;
  let broken = far;
  for (let i = 0; i < STEPS; i += 1) {
    const mid = safe.plus(broken).div(2);
    if (liquidatable(mid)) broken = mid;
    else safe = mid;
  }
  return broken.gt(0) ? broken : null;
}
