import { Dec, toDec, type DecimalInput } from "./decimal.js";

/** One sample of the venue's index (oracle) price. */
export interface IndexPoint {
  readonly timeMs: number;
  readonly indexUsd: DecimalInput;
}

/** One OHLC bar of the mark price; only the range is used. */
export interface MarkBar {
  readonly timeMs: number;
  readonly durationMs: number;
  readonly markLowUsd: DecimalInput;
  readonly markHighUsd: DecimalInput;
}

export interface ObservationOptions {
  /** Wait after reopen before reading the reopened index, so the snap has landed. */
  readonly settleMs: number;
  /** Largest allowed distance between a boundary and the sample used for it. */
  readonly maxGapMs: number;
}

/**
 * What happened over one past closed period, from the venue's own data.
 *
 * Two separate channels can liquidate a position:
 *  - during the closure, the mark moves within the band (markLow, markHigh);
 *  - at reopen, the index jumps from its last internal value to the external
 *    price (snap), with no cap.
 */
export interface ClosureObservation {
  readonly startUtc: Date;
  readonly reopenUtc: Date;
  /** Last external index at or before the start: the band centre. */
  readonly referenceUsd: Dec;
  /** Last index before reopen: the venue's internal (impact-priced) value. */
  readonly lastInternalUsd: Dec;
  /** First index at or after reopen + settle: the external price after the snap. */
  readonly reopenUsd: Dec;
  readonly markHighUsd: Dec;
  readonly markLowUsd: Dec;
  /** lastInternal / reference − 1: how far the internal price moved while closed. */
  readonly driftFraction: Dec;
  /** reopen / lastInternal − 1: the jump at reopen. */
  readonly snapFraction: Dec;
  /** reopen / reference − 1: the total move a holder faced across the closure. */
  readonly gapFraction: Dec;
  /** markHigh / reference − 1. */
  readonly maxUpFraction: Dec;
  /** 1 − markLow / reference. */
  readonly maxDownFraction: Dec;
}

interface ClosedPeriodLike {
  readonly startUtc: Date;
  readonly reopenUtc: Date;
}

function lastAtOrBefore(points: readonly IndexPoint[], timeMs: number): IndexPoint | undefined {
  let best: IndexPoint | undefined;
  for (const p of points) {
    if (p.timeMs <= timeMs && (!best || p.timeMs > best.timeMs)) best = p;
  }
  return best;
}

function firstAtOrAfter(points: readonly IndexPoint[], timeMs: number): IndexPoint | undefined {
  let best: IndexPoint | undefined;
  for (const p of points) {
    if (p.timeMs >= timeMs && (!best || p.timeMs < best.timeMs)) best = p;
  }
  return best;
}

/** Returns null when the data cannot support a measurement; it never fills gaps. */
export function observeClosure(
  period: ClosedPeriodLike,
  points: readonly IndexPoint[],
  bars: readonly MarkBar[],
  options: ObservationOptions,
): ClosureObservation | null {
  const startMs = period.startUtc.getTime();
  const reopenMs = period.reopenUtc.getTime();

  const reference = lastAtOrBefore(points, startMs);
  // Times are integer milliseconds, so "strictly before" is "at or before, minus 1 ms".
  const lastInternal = lastAtOrBefore(points, reopenMs - 1);
  const reopened = firstAtOrAfter(points, reopenMs + options.settleMs);
  if (!reference || startMs - reference.timeMs > options.maxGapMs) return null;
  if (!lastInternal || lastInternal.timeMs < startMs) return null;
  if (!reopened || reopened.timeMs - (reopenMs + options.settleMs) > options.maxGapMs) return null;

  const inside = bars.filter((b) => b.timeMs >= startMs && b.timeMs + b.durationMs <= reopenMs);
  if (inside.length === 0) return null;

  const referenceUsd = toDec(reference.indexUsd, "referenceUsd");
  const lastInternalUsd = toDec(lastInternal.indexUsd, "lastInternalUsd");
  const reopenUsd = toDec(reopened.indexUsd, "reopenUsd");
  const markHighUsd = Dec.max(...inside.map((b) => toDec(b.markHighUsd, "markHighUsd")));
  const markLowUsd = Dec.min(...inside.map((b) => toDec(b.markLowUsd, "markLowUsd")));
  const one = new Dec(1);

  return {
    startUtc: period.startUtc,
    reopenUtc: period.reopenUtc,
    referenceUsd,
    lastInternalUsd,
    reopenUsd,
    markHighUsd,
    markLowUsd,
    driftFraction: lastInternalUsd.div(referenceUsd).minus(one),
    snapFraction: reopenUsd.div(lastInternalUsd).minus(one),
    gapFraction: reopenUsd.div(referenceUsd).minus(one),
    maxUpFraction: markHighUsd.div(referenceUsd).minus(one),
    maxDownFraction: one.minus(markLowUsd.div(referenceUsd)),
  };
}

/** A measured closure as stored in the dataset: exact decimal strings, fractions left to derive. */
export interface ClosureRecord {
  readonly startUtc: string;
  readonly reopenUtc: string;
  readonly referenceUsd: string;
  readonly lastInternalUsd: string;
  readonly reopenUsd: string;
  readonly markHighUsd: string;
  readonly markLowUsd: string;
}

/** Rebuilds an observation from a stored record, with the same fractions observeClosure defines. */
export function observationFromRecord(record: ClosureRecord): ClosureObservation {
  const one = new Dec(1);
  const referenceUsd = new Dec(record.referenceUsd);
  const lastInternalUsd = new Dec(record.lastInternalUsd);
  const reopenUsd = new Dec(record.reopenUsd);
  const markHighUsd = new Dec(record.markHighUsd);
  const markLowUsd = new Dec(record.markLowUsd);
  return {
    startUtc: new Date(record.startUtc),
    reopenUtc: new Date(record.reopenUtc),
    referenceUsd,
    lastInternalUsd,
    reopenUsd,
    markHighUsd,
    markLowUsd,
    driftFraction: lastInternalUsd.div(referenceUsd).minus(one),
    snapFraction: reopenUsd.div(lastInternalUsd).minus(one),
    gapFraction: reopenUsd.div(referenceUsd).minus(one),
    maxUpFraction: markHighUsd.div(referenceUsd).minus(one),
    maxDownFraction: one.minus(markLowUsd.div(referenceUsd)),
  };
}
