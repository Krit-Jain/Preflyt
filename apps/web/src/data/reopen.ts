import study from "../../../../fixtures/research/reopen-study.json";
import type { RecordedMarket } from "../model/recorded-weekend.js";

/** The last `pnpm study:reopen` run: one recorded closure and its reopen, every stock perp. */
export const RECORDED_WEEKEND: {
  readonly markets: ReadonlyMap<string, RecordedMarket>;
  /** Markets whose mark reached the closed-market bound during the recording. */
  readonly reachedBound: readonly string[];
} = {
  markets: new Map(study.markets.map((m) => [m.symbol, m])),
  reachedBound: study.summary.reachedBound,
};
