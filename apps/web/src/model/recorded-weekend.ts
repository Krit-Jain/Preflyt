import { Dec, observationFromRecord } from "@preflyt/engine";
import type { ClosureDataset } from "./history.js";

/** One market's row of fixtures/research/reopen-study.json, the parts the app reads. */
export interface RecordedMarket {
  readonly symbol: string;
  readonly firstOpen: { readonly at: string } | null;
  /** Phoenix's index, measured as the closure history measures every past closure. */
  readonly index: { readonly driftFraction: number; readonly snapFraction: number } | null;
}

export interface RecordedWeekend {
  readonly reopenedAt: Date;
  /** How far Phoenix's price moved while closed, and the jump when the market reopened. */
  readonly driftFraction: Dec;
  readonly snapFraction: Dec;
  readonly reachedBound: boolean;
  /** Past closures before this one, and how many of them had a smaller jump at the reopen. */
  readonly pastCount: number;
  readonly pastSmaller: number;
}

/**
 * The recorded weekend for one market, set against the market's own past
 * closures by the same measure; null if the market did not reopen in the recording.
 */
export function compareRecordedWeekend(
  market: RecordedMarket | undefined,
  reachedBound: readonly string[],
  dataset: ClosureDataset | null,
): RecordedWeekend | null {
  if (!market?.firstOpen || !market.index) return null;
  const reopenedAt = new Date(market.firstOpen.at);
  const snap = new Dec(String(market.index.snapFraction));
  const past = (dataset?.closures ?? [])
    .map(observationFromRecord)
    .filter((o) => o.reopenUtc.getTime() < reopenedAt.getTime());
  return {
    reopenedAt,
    driftFraction: new Dec(String(market.index.driftFraction)),
    snapFraction: snap,
    reachedBound: reachedBound.includes(market.symbol),
    pastCount: past.length,
    pastSmaller: past.filter((o) => o.snapFraction.abs().lt(snap.abs())).length,
  };
}
