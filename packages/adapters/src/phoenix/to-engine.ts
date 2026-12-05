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

/**
 * Open positions from a trader view. Symbols are matched to market symbols; the
 * published spec's example uses a "-PERP" suffix that market symbols do not have.
 */
export function toVenuePositions(view: TraderView): VenuePosition[] {
  return view.positions
    .filter((p) => !new Dec(p.positionSize).isZero())
    .map((p) => {
      const size = new Dec(p.positionSize);
      const liquidation = new Dec(p.liquidationPrice);
      return {
        symbol: p.symbol.replace(/-PERP$/, ""),
        side: size.isNeg() ? "short" : "long",
        sizeBase: size.abs().toString(),
        entryPriceUsd: new Dec(p.entryPrice).toString(),
        liquidationPriceUsd: liquidation.gt(0) ? liquidation.toString() : null,
      };
    });
}
