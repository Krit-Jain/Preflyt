import { median, type MarketReopen } from "./reopen-study.js";

/** The recorded reopen jump of each market against the jumps of every past closure. */
export interface AgainstHistory {
  readonly pastClosures: number;
  readonly marketsWithHistory: number;
  /** Markets whose recorded jump was larger than every one of their own past jumps. */
  readonly largerThanOwnHistory: readonly string[];
  readonly pastMedianAbsSnapFraction: number | null;
  readonly pastLargestAbsSnapFraction: number | null;
  /** Markets whose recorded jump was larger than any past jump of any market. */
  readonly largerThanAnyPast: readonly string[];
}

/**
 * `pastAbsSnaps` holds, per market, the size of each past closure's jump at the
 * reopen (|reopen / last internal − 1|), from closures that ended before the recording.
 */
export function againstHistory(
  markets: readonly MarketReopen[],
  pastAbsSnaps: ReadonlyMap<string, readonly number[]>,
): AgainstHistory {
  const all = [...pastAbsSnaps.values()].flat();
  const largest = all.length === 0 ? null : Math.max(...all);
  const recorded = markets.flatMap((m) =>
    m.index ? [{ symbol: m.symbol, abs: Math.abs(m.index.snapFraction) }] : [],
  );
  const withHistory = recorded.filter((r) => (pastAbsSnaps.get(r.symbol)?.length ?? 0) > 0);
  return {
    pastClosures: all.length,
    marketsWithHistory: withHistory.length,
    largerThanOwnHistory: withHistory
      .filter((r) => (pastAbsSnaps.get(r.symbol) ?? []).every((p) => p < r.abs))
      .map((r) => r.symbol),
    pastMedianAbsSnapFraction: median(all),
    pastLargestAbsSnapFraction: largest,
    largerThanAnyPast:
      largest === null ? [] : recorded.filter((r) => r.abs > largest).map((r) => r.symbol),
  };
}
