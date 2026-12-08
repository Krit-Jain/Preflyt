import { Dec, initialMarginAt, type Side } from "@preflyt/engine";
import type { VenueAccount } from "@preflyt/adapters";
import type { MarketSummary } from "./market.js";

/** The parts of a market summary the account check reads. */
export type BandOf = Pick<MarketSummary, "markUsd" | "bandMinUsd" | "bandMaxUsd"> &
  Partial<Pick<MarketSummary, "marginTiers" | "maintenanceFraction">>;

export interface StressLine {
  readonly symbol: string;
  readonly side: Side;
  readonly markUsd: Dec;
  /** The closed-market bound furthest against the position. */
  readonly boundUsd: Dec;
  readonly pnlChangeUsd: Dec;
  readonly maintenanceNowUsd: Dec;
  readonly maintenanceAtBoundUsd: Dec;
}

export interface AccountStress {
  readonly equityNowUsd: Dec;
  readonly maintenanceNowUsd: Dec;
  readonly equityAtBoundsUsd: Dec;
  readonly maintenanceAtBoundsUsd: Dec;
  /** True when equity stays above maintenance with every line at its worst bound. */
  readonly holds: boolean;
  readonly lines: readonly StressLine[];
  /** Positions without a closed-market band (e.g. crypto), held at today's price. */
  readonly unpriced: readonly string[];
}

/**
 * A cross-margined account shares one pool of collateral, so Phoenix's
 * per-position liquidation price assumes the other positions stay put. While
 * the stock market is closed every stock perp is bounded at once; this moves
 * each stock position to its worst bound together and compares the account's
 * equity with its maintenance requirement there.
 */
export function stressAtBounds(
  account: VenueAccount,
  markets: ReadonlyMap<string, BandOf>,
): AccountStress {
  const lines: StressLine[] = [];
  const unpriced: string[] = [...account.otherSymbols];
  for (const p of account.positions) {
    const market = markets.get(p.symbol);
    if (!market) {
      unpriced.push(p.symbol);
      continue;
    }
    const size = new Dec(p.sizeBase);
    const bound = p.side === "long" ? market.bandMinUsd : market.bandMaxUsd;
    const move = bound.minus(market.markUsd);
    const maintenance = new Dec(p.maintenanceMarginUsd);
    // With resting orders, Phoenix recomputes the market's margin at the new price.
    const tiers = market.marginTiers;
    const atBound =
      p.orders && p.orders.length > 0 && tiers && market.maintenanceFraction
        ? initialMarginAt(
            {
              positionBase: p.side === "long" ? size : size.neg(),
              orders: p.orders,
              tiers,
              markUsd: market.markUsd,
            },
            bound,
          ).times(market.maintenanceFraction)
        : maintenance.times(bound).div(market.markUsd);
    lines.push({
      symbol: p.symbol,
      side: p.side,
      markUsd: market.markUsd,
      boundUsd: bound,
      pnlChangeUsd: p.side === "long" ? size.times(move) : size.times(move).neg(),
      maintenanceNowUsd: maintenance,
      maintenanceAtBoundUsd: atBound,
    });
  }
  const equityNow = new Dec(account.effectiveCollateralUsd);
  const maintenanceNow = new Dec(account.maintenanceMarginUsd);
  const equityAtBounds = lines.reduce((sum, l) => sum.plus(l.pnlChangeUsd), equityNow);
  const maintenanceAtBounds = lines.reduce(
    (sum, l) => sum.minus(l.maintenanceNowUsd).plus(l.maintenanceAtBoundUsd),
    maintenanceNow,
  );
  return {
    equityNowUsd: equityNow,
    maintenanceNowUsd: maintenanceNow,
    equityAtBoundsUsd: equityAtBounds,
    maintenanceAtBoundsUsd: maintenanceAtBounds,
    holds: equityAtBounds.gt(maintenanceAtBounds),
    lines,
    unpriced,
  };
}

export type StopReach = "inside" | "beyond";

/** Whether the closed-market mark can reach a stop-loss price. */
export function stopReach(side: Side, stopUsd: Dec, band: BandOf): StopReach {
  return side === "long"
    ? stopUsd.gte(band.bandMinUsd)
      ? "inside"
      : "beyond"
    : stopUsd.lte(band.bandMaxUsd)
      ? "inside"
      : "beyond";
}
