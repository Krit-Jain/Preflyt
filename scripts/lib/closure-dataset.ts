import type { Candle, MarketStatsPoint } from "@preflyt/adapters";
import {
  closedPeriodsBetween,
  observeClosure,
  type ObservationOptions,
  type SessionCalendar,
} from "@preflyt/engine";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** A measured closure, stored as exact decimal strings. Fractions are derived on load. */
export interface ClosureRecord {
  readonly startUtc: string;
  readonly reopenUtc: string;
  readonly referenceUsd: string;
  readonly lastInternalUsd: string;
  readonly reopenUsd: string;
  readonly markHighUsd: string;
  readonly markLowUsd: string;
}

export interface ExcludedClosure {
  readonly startUtc: string;
  readonly reopenUtc: string;
  readonly reason: string;
}

export interface ClosureRecords {
  readonly firstPointUtc: string | null;
  readonly lastPointUtc: string | null;
  readonly closures: ClosureRecord[];
  readonly excluded: ExcludedClosure[];
}

/**
 * Measures every closed period that lies fully inside the data's coverage.
 * A day of margin after the first sample skips the listing period, when the
 * venue's price history starts mid-session.
 */
export function buildClosureRecords(
  calendar: SessionCalendar,
  stats: readonly MarketStatsPoint[],
  candles: readonly Candle[],
  options: ObservationOptions,
): ClosureRecords {
  const points = stats
    .map((s) => ({ timeMs: Date.parse(s.timestamp), indexUsd: String(s.spot_price) }))
    .filter((p) => Number.isFinite(p.timeMs))
    .sort((a, b) => a.timeMs - b.timeMs);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last)
    return { firstPointUtc: null, lastPointUtc: null, closures: [], excluded: [] };

  const bars = candles.map((c) => ({
    timeMs: c.time,
    durationMs: HOUR_MS,
    markLowUsd: String(c.markLow),
    markHighUsd: String(c.markHigh),
  }));

  const periods = closedPeriodsBetween(
    calendar,
    new Date(first.timeMs + DAY_MS),
    new Date(last.timeMs - options.settleMs - options.maxGapMs),
  );

  const closures: ClosureRecord[] = [];
  const excluded: ExcludedClosure[] = [];
  for (const period of periods) {
    const o = observeClosure(period, points, bars, options);
    const startUtc = period.startUtc.toISOString();
    const reopenUtc = period.reopenUtc.toISOString();
    if (!o) {
      excluded.push({ startUtc, reopenUtc, reason: "missing index or mark samples at a boundary" });
      continue;
    }
    closures.push({
      startUtc,
      reopenUtc,
      referenceUsd: o.referenceUsd.toString(),
      lastInternalUsd: o.lastInternalUsd.toString(),
      reopenUsd: o.reopenUsd.toString(),
      markHighUsd: o.markHighUsd.toString(),
      markLowUsd: o.markLowUsd.toString(),
    });
  }

  return {
    firstPointUtc: new Date(first.timeMs).toISOString(),
    lastPointUtc: new Date(last.timeMs).toISOString(),
    closures,
    excluded,
  };
}
