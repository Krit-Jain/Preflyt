import {
  closedPeriodFor,
  Dec,
  liquidationPriceWithOrders,
  scaleOrderLevels,
  type MarginTier,
  type RestingOrder,
  type ScaleLevel,
  type SessionCalendar,
  type Side,
} from "@preflyt/engine";
import type { MarketView } from "@preflyt/adapters";
import { marginTiersOf } from "./agreement.js";
import type { PositionDraft } from "./check.js";
import { plain } from "./share.js";

/** The order types on Phoenix's order form. Each one ends as a position the check can read. */
export type OrderKind = "market" | "limit" | "scale" | "twap";

export interface OrderDraft {
  readonly kind: OrderKind;
  /** Scale: the price range, number of orders and the form's two distribution sliders in %. */
  readonly lowerUsd: string;
  readonly upperUsd: string;
  readonly count: string;
  readonly priceBiasPct: string;
  readonly sizeBiasPct: string;
  /** Scale: total size in shares, as Phoenix's form asks for it. */
  readonly sizeBase: string;
  /** TWAP: running time. */
  readonly twapMinutes: string;
}

export const DEFAULT_ORDER: OrderDraft = {
  kind: "market",
  lowerUsd: "",
  upperUsd: "",
  count: "5",
  priceBiasPct: "0",
  sizeBiasPct: "0",
  sizeBase: "",
  twapMinutes: "30",
};

export interface Ladder {
  readonly levels: readonly ScaleLevel[];
  readonly totalBase: Dec;
  /** Size-weighted average price if every level fills. */
  readonly averageUsd: Dec;
  readonly reducedForSize: boolean;
  readonly mergedLevels: boolean;
}

export type OrderErrors = Partial<Record<keyof OrderDraft, string>>;

const NUMBER = /^-?\d+(\.\d+)?$/;
const num = (v: string) => (NUMBER.test(v.trim()) ? new Dec(v.trim()) : null);

/** Phoenix's tick in dollars: tickSize quote lots per base lot, at 10^6 quote lots per dollar. */
export function tickUsdOf(market: MarketView): Dec | null {
  if (market.tickSize === undefined) return null;
  return new Dec(market.tickSize).times(new Dec(10).pow(market.baseLotsDecimals)).div(1_000_000);
}

/** The ladder Phoenix's form would place, or the fields to fix. */
export function ladderFor(order: OrderDraft, market: MarketView): Ladder | OrderErrors {
  const errors: OrderErrors = {};
  const lower = num(order.lowerUsd);
  const upper = num(order.upperUsd);
  const count = num(order.count);
  const priceBias = num(order.priceBiasPct);
  const sizeBias = num(order.sizeBiasPct);
  const size = num(order.sizeBase);
  if (!lower || lower.lte(0)) errors.lowerUsd = "Enter a price above zero.";
  if (!upper || (lower && upper.lte(lower))) errors.upperUsd = "Enter a price above the minimum.";
  if (!count || !count.isInteger() || count.lt(2)) errors.count = "Enter at least 2 orders.";
  if (!priceBias || priceBias.abs().gt(100)) errors.priceBiasPct = "Between −100% and 100%.";
  if (!sizeBias || sizeBias.abs().gt(100)) errors.sizeBiasPct = "Between −100% and 100%.";
  if (!size || size.lte(0)) errors.sizeBase = "Enter a size above zero.";
  const tickUsd = tickUsdOf(market);
  if (!tickUsd) errors.lowerUsd = "Phoenix's data for this market has no tick size.";
  if (Object.keys(errors).length > 0 || !lower || !upper || !count || !size || !tickUsd)
    return errors;

  const lots = size.times(new Dec(10).pow(market.baseLotsDecimals)).floor().toNumber();
  const preview = scaleOrderLevels({
    lowerUsd: lower,
    upperUsd: upper,
    orderCount: count.toNumber(),
    priceBias: (priceBias as Dec).div(100).toNumber(),
    sizeBias: (sizeBias as Dec).div(100).toNumber(),
    totalBaseLots: lots,
    baseLotsDecimals: market.baseLotsDecimals,
    tickUsd,
  });
  if (preview.levels.length === 0) return { sizeBase: "Too small for two orders of one lot." };
  const totalBase = preview.levels.reduce((a, l) => a.plus(l.sizeBase), new Dec(0));
  const notional = preview.levels.reduce(
    (a, l) => a.plus(l.sizeBase.times(l.priceUsd)),
    new Dec(0),
  );
  return {
    levels: preview.levels,
    totalBase,
    averageUsd: notional.div(totalBase),
    reducedForSize: preview.reducedForSize,
    mergedLevels: preview.mergedLevels,
  };
}

export const isLadder = (v: Ladder | OrderErrors): v is Ladder => "levels" in v;

/** The position the order ends as, in the terms the check reads. */
export function positionDraftFor(draft: PositionDraft, ladder: Ladder | null): PositionDraft {
  if (!ladder) return draft;
  return {
    ...draft,
    entryPriceUsd: plain(ladder.averageUsd, 6),
    positionUsd: plain(ladder.averageUsd.times(ladder.totalBase), 2),
  };
}

export interface PartialFill {
  readonly filled: number;
  /** The price of the order that filled last. */
  readonly filledAtUsd: Dec;
  readonly sizeBase: Dec;
  readonly averageUsd: Dec;
  /** Phoenix's order-aware liquidation price with the rest of the ladder still resting. */
  readonly liquidationUsd: Dec | null;
}

/**
 * The liquidation price after each step of the ladder fills. A long's bids fill
 * from the highest down and a short's asks from the lowest up, as the price moves
 * through them. The margin for the whole order (its value over the leverage) is
 * held from the start, and the unfilled orders keep adding margin as Phoenix
 * counts it, so each row uses the engine's order-aware rule.
 */
export function partialFills(
  ladder: Ladder,
  side: Side,
  leverage: Dec,
  market: MarketView,
): PartialFill[] | null {
  const tiers: MarginTier[] | null = marginTiersOf(market);
  if (!tiers) return null;
  const collateral = ladder.averageUsd.times(ladder.totalBase).div(leverage);
  const maintenanceFraction = new Dec(market.riskFactors.maintenanceBps).div(10_000);
  const order = [...ladder.levels].sort((a, b) =>
    side === "long" ? b.priceUsd.comparedTo(a.priceUsd) : a.priceUsd.comparedTo(b.priceUsd),
  );
  const rows: PartialFill[] = [];
  let size = new Dec(0);
  let cost = new Dec(0);
  order.forEach((level, i) => {
    size = size.plus(level.sizeBase);
    cost = cost.plus(level.sizeBase.times(level.priceUsd));
    const average = cost.div(size);
    const signed = side === "long" ? size : size.neg();
    const resting: RestingOrder[] = order.slice(i + 1).map((l) => ({
      side: side === "long" ? "bid" : "ask",
      priceUsd: l.priceUsd.toString(),
      sizeBase: l.sizeBase.toString(),
      reduceOnly: false,
    }));
    rows.push({
      filled: i + 1,
      filledAtUsd: level.priceUsd,
      sizeBase: size,
      averageUsd: average,
      liquidationUsd: liquidationPriceWithOrders(
        {
          effectiveCollateralUsd: collateral.plus(signed.times(level.priceUsd.minus(average))),
          otherMaintenanceUsd: new Dec(0),
          maintenanceFraction,
        },
        { positionBase: signed, orders: resting, tiers, markUsd: level.priceUsd },
      ),
    });
  });
  return rows;
}

export interface TwapWindow {
  readonly endsAt: Date;
  /** Minutes of the run that fall while the market is closed. */
  readonly closedMinutes: number;
  readonly totalMinutes: number;
}

/** How much of a TWAP started now runs while the stock's market is closed. */
export function twapWindow(
  calendar: SessionCalendar,
  at: Date,
  minutes: string,
): TwapWindow | null {
  const total = num(minutes);
  if (!total || total.lte(0)) return null;
  const totalMinutes = total.toNumber();
  const endsAt = new Date(at.getTime() + totalMinutes * 60_000);
  // Each closed period from the current or next one onward, until one starts after the run.
  let closedMs = 0;
  let cursor = at;
  while (cursor.getTime() < endsAt.getTime()) {
    const p = closedPeriodFor(calendar, cursor);
    if (p.startUtc.getTime() >= endsAt.getTime()) break;
    const start = Math.max(p.startUtc.getTime(), at.getTime());
    const end = Math.min(p.reopenUtc.getTime(), endsAt.getTime());
    if (end > start) closedMs += end - start;
    cursor = new Date(p.reopenUtc.getTime() + 1);
  }
  return { endsAt, closedMinutes: Math.round(closedMs / 60_000), totalMinutes };
}
