import type { MarketStats, MarketView } from "@preflyt/adapters";

/**
 * One compact row describing a market's session state at a moment in time.
 * Prices are kept as the API's exact decimal strings (or numbers, where the
 * API sends numbers) so the recording can be replayed without rounding.
 */
export interface MarketSnapshotRow {
  readonly recordedAt: string;
  readonly symbol: string;
  readonly status: string | null;
  readonly isAfterHours: boolean | null;
  readonly isReopen: boolean | null;
  readonly lastKnownIndexPriceUsd: string | null;
  readonly afterHoursRadiusUsd: string | null;
  readonly markBandMinUsd: string | null;
  readonly markBandMaxUsd: string | null;
  readonly executionBandMinUsd: string | null;
  readonly executionBandMaxUsd: string | null;
  readonly markPriceUsd: number;
  /** External feed in session; Phoenix's internal impact price while closed. */
  readonly oraclePriceUsd: number;
  readonly statsTimestampMs: number;
  readonly nextTransitionUtc: string | null;
}

export function toSnapshotRow(
  market: MarketView,
  stats: MarketStats,
  recordedAt: Date,
): MarketSnapshotRow {
  const session = market.commodityMetadata ?? null;
  return {
    recordedAt: recordedAt.toISOString(),
    symbol: market.symbol,
    status: session?.status ?? null,
    isAfterHours: session?.isAfterHours ?? null,
    isReopen: session?.isReopen ?? null,
    lastKnownIndexPriceUsd: session?.lastKnownIndexPrice?.ui ?? null,
    afterHoursRadiusUsd: session?.afterHoursRadius?.ui ?? null,
    markBandMinUsd: session?.markPriceBand?.min.ui ?? null,
    markBandMaxUsd: session?.markPriceBand?.max.ui ?? null,
    executionBandMinUsd: session?.executionPriceBand?.min.ui ?? null,
    executionBandMaxUsd: session?.executionPriceBand?.max.ui ?? null,
    markPriceUsd: stats.mark_price,
    oraclePriceUsd: stats.oracle_price,
    statsTimestampMs: Number(stats.timestamp_ms),
    nextTransitionUtc: market.metadata?.calendar?.nextMarketTransitionUtc ?? null,
  };
}

/**
 * Poll faster near a session transition, so the reopen snap is captured at
 * high resolution without recording the whole weekend at that rate.
 */
export function nextDelayMs(
  now: Date,
  transitions: readonly Date[],
  options: { baseIntervalMs: number; burstIntervalMs: number; burstWindowMs: number },
): number {
  const nearTransition = transitions.some(
    (t) => Math.abs(t.getTime() - now.getTime()) <= options.burstWindowMs,
  );
  return nearTransition ? options.burstIntervalMs : options.baseIntervalMs;
}
