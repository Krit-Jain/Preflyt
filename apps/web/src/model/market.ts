import {
  closedPeriodFor,
  Dec,
  regimeAt,
  type ClosedPeriod,
  type MarginTier,
  type RegimeState,
} from "@preflyt/engine";
import { toMarketContext, type BoundSource, type ReferenceSource } from "@preflyt/adapters";
import { calendarIdOf, type MarketSnapshot } from "../data/source.js";
import { marginTiersOf } from "./agreement.js";

export interface MarketSummary {
  readonly symbol: string;
  readonly name: string;
  readonly regime: RegimeState;
  /** The current closed period, or the next one. */
  readonly closedPeriod: ClosedPeriod;
  readonly referenceUsd: Dec;
  readonly referenceSource: ReferenceSource;
  readonly boundFraction: Dec;
  readonly boundSource: BoundSource;
  readonly bandMinUsd: Dec;
  readonly bandMaxUsd: Dec;
  readonly markUsd: Dec;
  readonly maxLeverage: Dec;
  readonly maintenanceFraction: Dec;
  /** Leverage tiers with their order risk factor, for Phoenix's order-aware margin; null if unpublished. */
  readonly marginTiers: readonly MarginTier[] | null;
  /** Phoenix's published fees as fractions of the fill's value (0.00035 is 0.035%). */
  readonly takerFeeFraction: Dec;
  readonly makerFeeFraction: Dec;
}

export function marketSummary(
  snapshot: MarketSnapshot,
  symbol: string,
  at: Date,
): MarketSummary | null {
  const view = snapshot.markets.find((m) => m.symbol === symbol);
  const calendar = view ? snapshot.calendars.get(calendarIdOf(view)) : undefined;
  const stats = snapshot.stats.get(symbol);
  const tier = view?.leverageTiers[0];
  if (!view || !calendar || !stats || !tier) return null;

  const { context, boundSource, referenceSource } = toMarketContext(
    view,
    calendar,
    stats.mark_price,
  );
  const reference = new Dec(context.referencePriceUsd);
  const bound = new Dec(context.boundFraction);
  return {
    symbol,
    name: view.metadata?.name ?? symbol,
    regime: regimeAt(context.calendar, at),
    closedPeriod: closedPeriodFor(context.calendar, at),
    referenceUsd: reference,
    referenceSource,
    boundFraction: bound,
    boundSource,
    bandMinUsd: reference.times(new Dec(1).minus(bound)),
    bandMaxUsd: reference.times(new Dec(1).plus(bound)),
    markUsd: new Dec(stats.mark_price),
    maxLeverage: new Dec(tier.maxLeverage),
    maintenanceFraction: new Dec(context.risk.maintenanceFraction),
    marginTiers: marginTiersOf(view),
    takerFeeFraction: new Dec(view.takerFee),
    makerFeeFraction: new Dec(view.makerFee),
  };
}
