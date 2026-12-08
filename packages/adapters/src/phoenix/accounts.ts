import { Dec, type RestingOrder } from "@preflyt/engine";
import type { TraderState, TraderStatePosition } from "./schemas.js";
import type { VenuePosition } from "./to-engine.js";

/** A position with the margin figures the account check needs. */
export interface AccountPosition extends VenuePosition {
  readonly positionValueUsd: string;
  readonly maintenanceMarginUsd: string;
  /** Phoenix's initial margin (resting orders included), the orders' share, and backstop margin. */
  readonly initialMarginUsd?: string;
  readonly limitOrderMarginUsd?: string;
  readonly backstopMarginUsd?: string;
  /** The stop-loss that fires first, or null when none is set. */
  readonly stopLossPriceUsd: string | null;
  /** This market's active resting orders, sizes in base units; absent when Phoenix lists none. */
  readonly orders?: readonly RestingOrder[];
}

/** One margin account: the cross-margin subaccount, or one isolated subaccount. */
export interface VenueAccount {
  readonly subaccountIndex: number;
  /** Phoenix's own word: healthy, unhealthy, underwater or zeroCollateralNoPositions. */
  readonly riskState: string;
  readonly effectiveCollateralUsd: string;
  readonly maintenanceMarginUsd: string;
  readonly positions: readonly AccountPosition[];
  /** Open positions in markets the caller has no lot size for (e.g. crypto). */
  readonly otherSymbols: readonly string[];
}

function positivePrice(value: string | undefined): string | null {
  if (value === undefined) return null;
  const price = new Dec(value);
  return price.gt(0) ? price.toString() : null;
}

/**
 * Stops fire on the mark: a long's when the mark falls to it, so the highest
 * fires first; a short's when the mark rises to it, so the lowest. Trigger prices
 * are in ticks; the position's own entry price gives the market's dollars per tick.
 */
function firstStopUsd(p: TraderStatePosition, long: boolean): string | null {
  // Only "active" stops count: every live stop on 8 Dec 2026 (40) was active, and assuming a stop
  // that may not fire would overstate the protection.
  const ticks = [...p.stopLossTriggers, ...p.conditionalStopLossTriggers]
    .filter((s) => s.status === "active")
    .map((s) => new Dec(s.trigger.triggerPriceTicks));
  const entryTicks = new Dec(p.entryPriceTicks);
  if (ticks.length === 0 || entryTicks.isZero()) return null;
  const first = long ? Dec.max(...ticks) : Dec.min(...ticks);
  return first.times(p.entryPriceUsd).div(entryTicks).toString();
}

/**
 * Every subaccount that holds a position. Sizes are base lots, converted with the
 * market's `baseLotsDecimals`; positions in markets without one are listed by
 * symbol only.
 */
export function toVenueAccounts(
  state: TraderState,
  baseLotsDecimals: (symbol: string) => number | undefined,
): VenueAccount[] {
  return state.snapshot.subaccounts.flatMap((sub): VenueAccount[] => {
    const rows = (sub.positions ?? []).filter((p) => p.basePositionLots !== "0");
    if (!sub.margin || rows.length === 0) return [];
    const margins = sub.margin.positions;
    const positions: AccountPosition[] = [];
    const otherSymbols: string[] = [];
    for (const p of rows) {
      const decimals = baseLotsDecimals(p.symbol);
      const margin = margins[p.symbol];
      if (decimals === undefined || !margin) {
        otherSymbols.push(p.symbol);
        continue;
      }
      const lots = new Dec(p.basePositionLots);
      const unit = new Dec(10).pow(decimals);
      const orders = (sub.orders ?? [])
        .filter((m) => m.symbol === p.symbol)
        .flatMap((m) => m.orders)
        .filter((o) => o.status === undefined || o.status === "active")
        .map((o): RestingOrder => ({
          side: o.side,
          priceUsd: new Dec(o.priceUsd).toString(),
          sizeBase: new Dec(o.sizeRemainingLots).div(unit).toString(),
          reduceOnly: o.reduceOnly,
        }));
      positions.push({
        symbol: p.symbol,
        side: lots.isNeg() ? "short" : "long",
        sizeBase: lots.abs().div(unit).toString(),
        entryPriceUsd: new Dec(p.entryPriceUsd).toString(),
        liquidationPriceUsd: positivePrice(margin.liquidationPrice),
        positionValueUsd: new Dec(margin.positionValue).abs().toString(),
        maintenanceMarginUsd: new Dec(margin.maintenanceMargin).toString(),
        stopLossPriceUsd: firstStopUsd(p, !lots.isNeg()),
        ...(orders.length === 0 ? {} : { orders }),
        ...(margin.initialMargin === undefined
          ? {}
          : { initialMarginUsd: new Dec(margin.initialMargin).toString() }),
        ...(margin.limitOrderMargin === undefined
          ? {}
          : { limitOrderMarginUsd: new Dec(margin.limitOrderMargin).toString() }),
        ...(margin.backstopMargin === undefined
          ? {}
          : { backstopMarginUsd: new Dec(margin.backstopMargin).toString() }),
      });
    }
    return [
      {
        subaccountIndex: sub.subaccountIndex,
        riskState: sub.margin.riskState,
        effectiveCollateralUsd: new Dec(sub.margin.effectiveCollateral).toString(),
        maintenanceMarginUsd: new Dec(sub.margin.maintenanceMargin).toString(),
        positions,
        otherSymbols,
      },
    ];
  });
}
