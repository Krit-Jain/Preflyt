import { Dec } from "@preflyt/engine";
import type { MarketSnapshotRow } from "./market-snapshot.js";

/**
 * What one recorded closure and its reopen show for one market. Prices are the
 * mark, which is what liquidation uses; the Friday reference is Phoenix's last
 * known index, which the closed-market bounds are centred on.
 */
export interface MarketReopen {
  readonly symbol: string;
  readonly fridayIndexUsd: string;
  /** The closed-market bound as a fraction of the Friday index. */
  readonly boundFraction: number;
  readonly closedSamples: number;
  /** Closed samples whose mark lay outside Phoenix's published mark band. */
  readonly outsideBand: number;
  /** The largest share of the bound the mark used, 1 meaning it reached the bound. */
  readonly maxBoundUse: number;
  /** Closed samples with the mark at the bound or within 1% of it. */
  readonly atBoundSamples: number;
  /** Mark (what liquidation uses) and Phoenix's index (oracle) at each end of the reopen. */
  readonly lastClosed: Sample;
  readonly firstOpen: Sample | null;
  /** Mark at the end of the closure against the Friday index. */
  readonly weekendMoveFraction: number;
  /** First open mark against the Friday index and against the last closed mark. */
  readonly reopenFromFridayFraction: number | null;
  readonly reopenFromWeekendFraction: number | null;
  /**
   * The index measures of the historical closure study, so one weekend can be set
   * against every past one: the whole move from Friday, the part made while
   * closed, and the jump at the reopen itself.
   */
  readonly index: {
    readonly gapFraction: number;
    readonly driftFraction: number;
    readonly snapFraction: number;
  } | null;
}

export interface Sample {
  readonly at: string;
  readonly markUsd: number;
  readonly indexUsd: number;
}

/** At or within 1% of the bound counts as reaching it: the mark moves in ticks. */
export const AT_BOUND = 0.99;

function isClosed(row: MarketSnapshotRow): boolean {
  return (
    row.isAfterHours === true &&
    row.lastKnownIndexPriceUsd !== null &&
    row.afterHoursRadiusUsd !== null &&
    row.markBandMinUsd !== null &&
    row.markBandMaxUsd !== null
  );
}

const round = (x: Dec) => Number(x.toFixed(6));

/** One market's closure, from its rows in time order; null if it has no closed sample. */
export function studyMarket(rows: readonly MarketSnapshotRow[]): MarketReopen | null {
  let closed = 0;
  let outside = 0;
  let atBound = 0;
  let maxUse = new Dec(0);
  let last: MarketSnapshotRow | null = null;
  let firstOpen: MarketSnapshotRow | null = null;
  for (const row of rows) {
    if (isClosed(row)) {
      // A closure after a reopen would be a second closure; one study covers one.
      if (firstOpen) break;
      closed += 1;
      const mark = new Dec(row.markPriceUsd);
      const index = new Dec(row.lastKnownIndexPriceUsd as string);
      const radius = new Dec(row.afterHoursRadiusUsd as string);
      if (mark.lt(row.markBandMinUsd as string) || mark.gt(row.markBandMaxUsd as string))
        outside += 1;
      if (radius.gt(0)) {
        const use = mark.minus(index).abs().div(radius);
        if (use.gt(maxUse)) maxUse = use;
        if (use.gte(AT_BOUND)) atBound += 1;
      }
      last = row;
    } else if (last && !firstOpen && row.isAfterHours === false) {
      firstOpen = row;
    }
  }
  if (!last) return null;
  const friday = new Dec(last.lastKnownIndexPriceUsd as string);
  const weekend = new Dec(last.markPriceUsd);
  const open = firstOpen ? new Dec(firstOpen.markPriceUsd) : null;
  const sample = (r: MarketSnapshotRow): Sample => ({
    at: r.recordedAt,
    markUsd: r.markPriceUsd,
    indexUsd: r.oraclePriceUsd,
  });
  return {
    symbol: last.symbol,
    fridayIndexUsd: last.lastKnownIndexPriceUsd as string,
    boundFraction: round(new Dec(last.afterHoursRadiusUsd as string).div(friday)),
    closedSamples: closed,
    outsideBand: outside,
    maxBoundUse: round(maxUse),
    atBoundSamples: atBound,
    lastClosed: sample(last),
    firstOpen: firstOpen ? sample(firstOpen) : null,
    weekendMoveFraction: round(weekend.div(friday).minus(1)),
    reopenFromFridayFraction: open ? round(open.div(friday).minus(1)) : null,
    reopenFromWeekendFraction: open ? round(open.div(weekend).minus(1)) : null,
    index: firstOpen
      ? {
          gapFraction: round(new Dec(firstOpen.oraclePriceUsd).div(friday).minus(1)),
          driftFraction: round(new Dec(last.oraclePriceUsd).div(friday).minus(1)),
          snapFraction: round(new Dec(firstOpen.oraclePriceUsd).div(last.oraclePriceUsd).minus(1)),
        }
      : null,
  };
}

/** What the open-session rows say about the fields Phoenix publishes while a market is open. */
export interface OpenSession {
  readonly samples: number;
  readonly statuses: readonly string[];
  /** Open rows that still carried a mark band or a non-zero closed-market radius. */
  readonly withBands: number;
  readonly isReopenTrue: number;
}

export function openSession(rows: readonly MarketSnapshotRow[]): OpenSession {
  const open = rows.filter((r) => r.isAfterHours === false);
  return {
    samples: open.length,
    statuses: [...new Set(open.map((r) => r.status ?? "null"))].sort(),
    withBands: open.filter(
      (r) =>
        r.markBandMinUsd !== null ||
        r.markBandMaxUsd !== null ||
        (r.afterHoursRadiusUsd !== null && !new Dec(r.afterHoursRadiusUsd).isZero()),
    ).length,
    isReopenTrue: rows.filter((r) => r.isReopen === true).length,
  };
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1
    ? (s[mid] as number)
    : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

export interface ReopenSummary {
  readonly markets: number;
  readonly closedSamples: number;
  readonly outsideBand: number;
  /** Markets whose mark reached the bound at least once. */
  readonly reachedBound: readonly string[];
  readonly reopened: number;
  /** Which reference the first open mark was nearer to; ties count for neither. */
  readonly fridayNearer: number;
  readonly weekendNearer: number;
  readonly medianWeekendMoveFraction: number | null;
  readonly medianAbsReopenFromWeekendFraction: number | null;
  readonly medianAbsReopenFromFridayFraction: number | null;
  readonly largestReopenFromWeekend: { readonly symbol: string; readonly fraction: number } | null;
  /** Time between the last closed and the first open sample, the widest across markets. */
  readonly maxReopenGapMs: number | null;
  readonly index: IndexSummary;
}

/** A reopen move of at least this counts for "priced in", as in the closure study. */
export const PRICED_IN_MIN_GAP = 0.01;

/** The closure study's index measures over this one closure. */
export interface IndexSummary {
  readonly medianAbsGapFraction: number | null;
  readonly medianAbsSnapFraction: number | null;
  readonly largestSnap: { readonly symbol: string; readonly fraction: number } | null;
  readonly pricedIn: {
    /** Markets whose whole move from Friday was at least PRICED_IN_MIN_GAP. */
    readonly considered: number;
    /** Of those, the index moved the same way while closed. */
    readonly sameDirection: number;
    /** Of those, the index went further while closed than the market reopened. */
    readonly overshot: number;
    /** Median of drift / gap: above 1 means the weekend price overshot the reopen. */
    readonly medianShare: number | null;
  };
}

function summarizeIndex(markets: readonly MarketReopen[]): IndexSummary {
  const measured = markets.flatMap((m) => (m.index ? [{ symbol: m.symbol, ...m.index }] : []));
  const big = measured.filter((x) => Math.abs(x.gapFraction) >= PRICED_IN_MIN_GAP);
  const same = big.filter(
    (x) => x.driftFraction !== 0 && x.driftFraction < 0 === x.gapFraction < 0,
  );
  const largest = measured.reduce<{ symbol: string; fraction: number } | null>(
    (best, x) =>
      best === null || Math.abs(x.snapFraction) > Math.abs(best.fraction)
        ? { symbol: x.symbol, fraction: x.snapFraction }
        : best,
    null,
  );
  return {
    medianAbsGapFraction: median(measured.map((x) => Math.abs(x.gapFraction))),
    medianAbsSnapFraction: median(measured.map((x) => Math.abs(x.snapFraction))),
    largestSnap: largest,
    pricedIn: {
      considered: big.length,
      sameDirection: same.length,
      overshot: same.filter((x) => Math.abs(x.driftFraction) > Math.abs(x.gapFraction)).length,
      medianShare: median(big.map((x) => Number((x.driftFraction / x.gapFraction).toFixed(6)))),
    },
  };
}

export function summarizeReopen(markets: readonly MarketReopen[]): ReopenSummary {
  const reopened = markets.filter(
    (m): m is MarketReopen & { firstOpen: NonNullable<MarketReopen["firstOpen"]> } =>
      m.firstOpen !== null,
  );
  let friday = 0;
  let weekend = 0;
  for (const m of reopened) {
    // Distances in dollars from the open, so the two references share a base.
    const open = new Dec(m.firstOpen.markUsd);
    const dFriday = open.minus(m.fridayIndexUsd).abs();
    const dWeekend = open.minus(m.lastClosed.markUsd).abs();
    if (dFriday.lt(dWeekend)) friday += 1;
    else if (dWeekend.lt(dFriday)) weekend += 1;
  }
  const largest = reopened.reduce<{ symbol: string; fraction: number } | null>((best, m) => {
    const f = m.reopenFromWeekendFraction as number;
    return best === null || Math.abs(f) > Math.abs(best.fraction)
      ? { symbol: m.symbol, fraction: f }
      : best;
  }, null);
  const gaps = reopened.map((m) => Date.parse(m.firstOpen.at) - Date.parse(m.lastClosed.at));
  return {
    markets: markets.length,
    closedSamples: markets.reduce((n, m) => n + m.closedSamples, 0),
    outsideBand: markets.reduce((n, m) => n + m.outsideBand, 0),
    reachedBound: markets.filter((m) => m.maxBoundUse >= AT_BOUND).map((m) => m.symbol),
    reopened: reopened.length,
    fridayNearer: friday,
    weekendNearer: weekend,
    medianWeekendMoveFraction: median(markets.map((m) => m.weekendMoveFraction)),
    medianAbsReopenFromWeekendFraction: median(
      reopened.map((m) => Math.abs(m.reopenFromWeekendFraction as number)),
    ),
    medianAbsReopenFromFridayFraction: median(
      reopened.map((m) => Math.abs(m.reopenFromFridayFraction as number)),
    ),
    largestReopenFromWeekend: largest,
    maxReopenGapMs: gaps.length === 0 ? null : Math.max(...gaps),
    index: summarizeIndex(markets),
  };
}
