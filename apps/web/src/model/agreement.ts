import { Dec, liquidationPriceWithOrders, type MarginTier } from "@preflyt/engine";
import type { AccountPosition, MarketView, VenueAccount } from "@preflyt/adapters";

const BPS = 10_000;

/**
 * The price at which the account's equity meets its maintenance requirement when
 * only this position's price moves: the model the stress test and the replay use.
 * Equity moves with the position's PnL; its maintenance scales with its price.
 * Holds while positive PnL counts in full (Phoenix's upnlBps 10000 on every market).
 */
export function impliedLiquidationUsd(account: VenueAccount, p: AccountPosition): Dec | null {
  const size = new Dec(p.sizeBase);
  if (size.isZero()) return null;
  const mark = new Dec(p.positionValueUsd).div(size);
  const signed = p.side === "long" ? size : size.neg();
  const perDollar = signed.minus(new Dec(p.maintenanceMarginUsd).div(mark));
  if (perDollar.isZero()) return null;
  const shortfall = new Dec(account.maintenanceMarginUsd).minus(account.effectiveCollateralUsd);
  const price = mark.plus(shortfall.div(perDollar));
  return price.gt(0) ? price : null;
}

/** A market's leverage tiers in base units, or null when Phoenix omits the order risk factor. */
export function marginTiersOf(market: MarketView): MarginTier[] | null {
  const unit = new Dec(10).pow(market.baseLotsDecimals);
  const tiers: MarginTier[] = [];
  for (const t of market.leverageTiers) {
    if (t.limitOrderRiskFactorBps === undefined) return null;
    tiers.push({
      maxLeverage: t.maxLeverage,
      maxSizeBase: new Dec(t.maxSizeBaseLots).div(unit).toString(),
      limitOrderRiskFactorBps: t.limitOrderRiskFactorBps,
    });
  }
  return tiers;
}

/**
 * The same price under Phoenix's own liquidation rule, which recomputes this
 * market's margin at each price with the account's resting orders aggregated
 * (see the engine's order-margin). The rest of the account keeps its reported
 * maintenance.
 */
export function orderAwareLiquidationUsd(
  account: VenueAccount,
  p: AccountPosition,
  tiers: readonly MarginTier[],
  maintenanceBps: number,
): Dec | null {
  const size = new Dec(p.sizeBase);
  if (size.isZero()) return null;
  return liquidationPriceWithOrders(
    {
      effectiveCollateralUsd: new Dec(account.effectiveCollateralUsd),
      otherMaintenanceUsd: new Dec(account.maintenanceMarginUsd).minus(p.maintenanceMarginUsd),
      maintenanceFraction: new Dec(maintenanceBps).div(BPS),
    },
    {
      positionBase: p.side === "long" ? size : size.neg(),
      orders: p.orders ?? [],
      tiers,
      markUsd: new Dec(p.positionValueUsd).div(size),
    },
  );
}

export interface Agreement {
  readonly compared: number;
  /** Within 0.1% and within 1% of Phoenix's figure. */
  readonly withinTenthPct: number;
  readonly withinOnePct: number;
  readonly medianErrorFraction: string | null;
  readonly maxErrorFraction: string | null;
}

export interface MarginAgreement {
  /** Our implied liquidation price against Phoenix's, in accounts without resting orders. */
  readonly liquidation: Agreement;
  /** The same in accounts with resting orders, whose margin the model treats as position margin. */
  readonly liquidationWithOrders: Agreement;
  /** The accounts with resting orders again, under Phoenix's order-aware rule; absent without tier data. */
  readonly liquidationWithOrdersAggregate?: Agreement;
  /** Phoenix gives no price and neither do we, or only one of us does. */
  readonly bothWithoutPrice: number;
  readonly oneWithoutPrice: number;
  /** Phoenix's maintenance and backstop margin against the published bps of its initial margin (orders included). */
  readonly maintenance: Agreement;
  readonly backstop: Agreement;
}

const TENTH = new Dec("0.001");
const ONE = new Dec("0.01");
// Phoenix rounds margins to the cent; on a small position that alone moves the ratio.
const CENT = new Dec("0.01");

function agreement(errors: readonly Dec[]): Agreement {
  const sorted = [...errors].sort((a, b) => a.comparedTo(b));
  const mid = sorted.length === 0 ? null : sorted[Math.floor((sorted.length - 1) / 2)];
  return {
    compared: sorted.length,
    withinTenthPct: sorted.filter((e) => e.lte(TENTH)).length,
    withinOnePct: sorted.filter((e) => e.lte(ONE)).length,
    medianErrorFraction: mid ? mid.toFixed(6) : null,
    maxErrorFraction: sorted.at(-1)?.toFixed(6) ?? null,
  };
}

/** Relative error of a margin against bps of initial margin, forgiving one cent of rounding. */
function ratioError(marginUsd: string, initialUsd: Dec, bps: number): Dec {
  const expected = initialUsd.times(bps).div(BPS);
  const gap = new Dec(marginUsd).minus(expected).abs();
  return Dec.max(gap.minus(CENT), 0).div(expected);
}

/** How closely Preflyt's margin model reproduces Phoenix's own figures on real accounts. */
export function checkAgainstPhoenix(
  accounts: readonly VenueAccount[],
  riskFactors: ReadonlyMap<string, MarketView["riskFactors"]>,
  tiers?: ReadonlyMap<string, readonly MarginTier[]>,
): MarginAgreement {
  const liq: Dec[] = [];
  const liqWithOrders: Dec[] = [];
  const liqAggregate: Dec[] = [];
  const maintenance: Dec[] = [];
  const backstop: Dec[] = [];
  let both = 0;
  let one = 0;
  for (const account of accounts) {
    const orders = account.positions.some((p) => new Dec(p.limitOrderMarginUsd ?? 0).gt(0));
    for (const p of account.positions) {
      const ours = impliedLiquidationUsd(account, p);
      const theirs = p.liquidationPriceUsd === null ? null : new Dec(p.liquidationPriceUsd);
      if (ours && theirs) (orders ? liqWithOrders : liq).push(ours.minus(theirs).abs().div(theirs));
      else if (!ours && !theirs) both += 1;
      else one += 1;

      const factors = riskFactors.get(p.symbol);
      const marketTiers = tiers?.get(p.symbol);
      if (orders && theirs && factors && marketTiers) {
        const aggregate = orderAwareLiquidationUsd(account, p, marketTiers, factors.maintenanceBps);
        // A missing price counts as fully wrong rather than dropping the account.
        liqAggregate.push(aggregate ? aggregate.minus(theirs).abs().div(theirs) : new Dec(1));
      }
      const initial = p.initialMarginUsd ? new Dec(p.initialMarginUsd) : null;
      if (!factors || !initial || initial.lte(CENT)) continue;
      maintenance.push(ratioError(p.maintenanceMarginUsd, initial, factors.maintenanceBps));
      if (p.backstopMarginUsd !== undefined)
        backstop.push(ratioError(p.backstopMarginUsd, initial, factors.backstopBps));
    }
  }
  return {
    liquidation: agreement(liq),
    liquidationWithOrders: agreement(liqWithOrders),
    ...(tiers ? { liquidationWithOrdersAggregate: agreement(liqAggregate) } : {}),
    bothWithoutPrice: both,
    oneWithoutPrice: one,
    maintenance: agreement(maintenance),
    backstop: agreement(backstop),
  };
}
