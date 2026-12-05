import type { Dec } from "@preflyt/engine";
import { closureCrossoverLeverage, tierForSize, toDec, type Side } from "@preflyt/engine";
import type { CheckResult } from "./check.js";
import type { MarketSummary } from "./market.js";

export interface PriceProbe {
  readonly priceUsd: Dec;
  /** Move from the last real-market price (the band centre). */
  readonly moveFraction: Dec;
  readonly insideBounds: boolean;
  readonly liquidated: boolean;
  /** Collateral plus profit or loss at this price; null when Phoenix's estimate is used. */
  readonly equityUsd: Dec | null;
  /** Phoenix's maintenance requirement at this price; null when Phoenix's estimate is used. */
  readonly maintenanceUsd: Dec | null;
}

/**
 * What a mark at `priceUsd` would mean for the position. A typed position uses the
 * same margin model as its liquidation price (liquidated when equity ≤ maintenance);
 * a wallet position, whose margin is shared across the account, only compares with
 * Phoenix's liquidation estimate.
 */
export function probePrice(result: CheckResult, priceUsd: Dec): PriceProbe {
  const { position, verdict, market } = result;
  const reference = toDec(market.context.referencePriceUsd, "referencePriceUsd");
  const closure = verdict.closure;
  const base = {
    priceUsd,
    moveFraction: priceUsd.div(reference).minus(1),
    insideBounds: priceUsd.gte(closure.bandMinUsd) && priceUsd.lte(closure.bandMaxUsd),
  };
  const liq = verdict.liquidationPriceUsd;

  if (verdict.liquidationSource === "SUPPLIED") {
    const liquidated =
      liq !== null && (position.side === "long" ? priceUsd.lte(liq) : priceUsd.gte(liq));
    return { ...base, liquidated, equityUsd: null, maintenanceUsd: null };
  }

  const size = toDec(position.sizeBase, "sizeBase");
  const entry = toDec(position.entryPriceUsd, "entryPriceUsd");
  const pnl = size.times(position.side === "long" ? priceUsd.minus(entry) : entry.minus(priceUsd));
  const equityUsd = toDec(position.collateralUsd, "collateralUsd").plus(pnl);
  const tier = tierForSize(market.context.risk, position.sizeBase);
  const maintenanceUsd = size
    .times(priceUsd)
    .times(toDec(market.context.risk.maintenanceFraction, "maintenanceFraction"))
    .div(tier.maxLeverage);
  return { ...base, liquidated: equityUsd.lte(maintenanceUsd), equityUsd, maintenanceUsd };
}

/** Leverage above which a new position at the band centre can be liquidated while closed. */
export function crossoverFor(summary: MarketSummary, side: Side): Dec {
  return closureCrossoverLeverage(side, {
    boundFraction: summary.boundFraction,
    maintenanceFraction: summary.maintenanceFraction,
    tierMaxLeverage: summary.maxLeverage,
  });
}
