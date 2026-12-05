import { Dec, type MarketContext, type SessionCalendar, type Side } from "@preflyt/engine";
import type { MarketCalendar } from "./client.js";
import type { MarketView, TraderView } from "./schemas.js";

/**
 * Calendar interpretation from Phoenix's docs (Index Price, Equity and ETF
 * Perps): session times are US Eastern, and INTERNAL is the impact-priced,
 * bounded period. Kept as data so a rule change is a config change.
 */
export const PHOENIX_CALENDAR_RULES = {
  timeZone: "America/New_York",
  closedSessions: ["INTERNAL"],
} as const;

/** Where the closed-period bound came from. */
export type BoundSource =
  /** The venue's live band (afterHoursRadius / lastKnownIndexPrice) during a closed period. */
  | "venue-band"
  /** No live band (market open): the documented rule, 1 / max leverage of the first tier. */
  | "documented-rule";

/** Where the band centre came from. */
export type ReferenceSource = "last-external-price" | "current-mark";

export interface PhoenixMarketContext {
  readonly context: MarketContext;
  readonly boundSource: BoundSource;
  readonly referenceSource: ReferenceSource;
}

export function toSessionCalendar(calendar: MarketCalendar): SessionCalendar {
  return {
    id: calendar.calendarId,
    timeZone: PHOENIX_CALENDAR_RULES.timeZone,
    closedSessions: PHOENIX_CALENDAR_RULES.closedSessions,
    weeklySchedule: calendar.document.weekly_schedule,
    dateOverrides: calendar.document.date_overrides,
  };
}

/**
 * Builds the engine's view of a Phoenix market. During a closed period the
 * venue's own band and last external price are used; otherwise the bound
 * follows the documented 1 / max-leverage rule around the current mark.
 */
export function toMarketContext(
  market: MarketView,
  calendar: MarketCalendar,
  currentMarkUsd: string | number,
): PhoenixMarketContext {
  const firstTier = market.leverageTiers[0];
  if (!firstTier) throw new RangeError(`${market.symbol} has no leverage tiers`);

  const session = market.commodityMetadata;
  const radius = session?.afterHoursRadius?.ui;
  const lastExternal = session?.lastKnownIndexPrice?.ui;
  const hasVenueBand = Boolean(session?.isAfterHours && radius && lastExternal);

  const referencePriceUsd = hasVenueBand && lastExternal ? lastExternal : String(currentMarkUsd);
  const boundFraction =
    hasVenueBand && radius && lastExternal
      ? new Dec(radius).div(lastExternal)
      : new Dec(1).div(firstTier.maxLeverage);

  return {
    context: {
      symbol: market.symbol,
      calendar: toSessionCalendar(calendar),
      risk: {
        baseLotsDecimals: market.baseLotsDecimals,
        leverageTiers: market.leverageTiers,
        maintenanceFraction: new Dec(market.riskFactors.maintenanceBps).div(10_000),
      },
      boundFraction,
      referencePriceUsd,
      earningsDates: (market.metadata?.earningsDatesV2 ?? []).map((e) => ({
        date: e.date,
        time: e.time ?? null,
      })),
    },
    boundSource: hasVenueBand ? "venue-band" : "documented-rule",
    referenceSource: hasVenueBand ? "last-external-price" : "current-mark",
  };
}

/** A Phoenix position as the engine sees it, with Phoenix's own liquidation price. */
export interface VenuePosition {
  readonly symbol: string;
  readonly side: Side;
  readonly sizeBase: string;
  readonly entryPriceUsd: string;
  /**
   * Phoenix's estimate for the whole cross-margined account, or null when Phoenix
   * reports none ("-1"). Never replaced by a model: a single-position model would
   * ignore the account's other positions.
   */
  readonly liquidationPriceUsd: string | null;
}

/** A position with the margin figures the account check needs. */
export interface AccountPosition extends VenuePosition {
  readonly positionValueUsd: string;
  readonly maintenanceMarginUsd: string;
  /** Phoenix's best stop-loss trigger price, or null when none is set. */
  readonly stopLossPriceUsd: string | null;
}

/** A trader account's margin state as Phoenix reports it. */
export interface VenueAccount {
  /** Phoenix's own word: healthy, unhealthy, underwater or zeroCollateralNoPositions. */
  readonly riskState: string;
  readonly effectiveCollateralUsd: string;
  readonly maintenanceMarginUsd: string;
  readonly positions: readonly AccountPosition[];
}

function positivePrice(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const price = new Dec(value);
  return price.gt(0) ? price.toString() : null;
}

/**
 * Open positions and margin figures from a trader view. Symbols are matched to
 * market symbols; the published spec's example uses a "-PERP" suffix that market
 * symbols do not have.
 */
export function toVenueAccount(view: TraderView): VenueAccount {
  const positions = view.positions
    .filter((p) => !new Dec(p.positionSize).isZero())
    .map((p): AccountPosition => {
      const size = new Dec(p.positionSize);
      return {
        symbol: p.symbol.replace(/-PERP$/, ""),
        side: size.isNeg() ? "short" : "long",
        sizeBase: size.abs().toString(),
        entryPriceUsd: new Dec(p.entryPrice).toString(),
        liquidationPriceUsd: positivePrice(p.liquidationPrice),
        positionValueUsd: new Dec(p.positionValue).abs().toString(),
        maintenanceMarginUsd: new Dec(p.maintenanceMargin).toString(),
        stopLossPriceUsd: positivePrice(p.stopLossPrice),
      };
    });
  return {
    riskState: view.riskState,
    effectiveCollateralUsd: new Dec(view.effectiveCollateral).toString(),
    maintenanceMarginUsd: new Dec(view.maintenanceMargin).toString(),
    positions,
  };
}

/** The open positions alone, in the form a shared link can carry. */
export function toVenuePositions(view: TraderView): VenuePosition[] {
  return toVenueAccount(view).positions.map(
    ({ symbol, side, sizeBase, entryPriceUsd, liquidationPriceUsd }) => ({
      symbol,
      side,
      sizeBase,
      entryPriceUsd,
      liquidationPriceUsd,
    }),
  );
}
