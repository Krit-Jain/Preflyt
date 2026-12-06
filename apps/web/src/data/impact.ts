import documented from "../../../../fixtures/reference/phoenix-impact-pricing.json";
import study from "../../../../fixtures/research/impact-pricing-study.json";
import { createPhoenixHttpClient, type Orderbook } from "@preflyt/adapters";
import type { ImpactModel } from "../model/pull.js";

/**
 * Phoenix's documented $1 000 impact notional with the time constant measured
 * by pnpm study:impact; the documented default is kept for the explanation.
 */
export const IMPACT: ImpactModel & {
  readonly documentedTimeConstantMs: number;
  readonly docsUrl: string;
  readonly measured: {
    readonly firstUtc: string;
    readonly lastUtc: string;
    readonly correlation: number;
    readonly steps: number;
  };
  /** Out-of-sample checks of the fixed-book projection; n is 0 until a long recording is studied. */
  readonly horizons: readonly {
    readonly horizonMs: number;
    readonly n: number;
    readonly modelMaeFraction: number | null;
    readonly holdMaeFraction: number | null;
  }[];
} = {
  notionalUsd: documented.notionalUsd,
  timeConstantMs: study.fit.timeConstantMs,
  documentedTimeConstantMs: documented.timeConstantMs,
  docsUrl: documented.source.url,
  measured: {
    firstUtc: study.recording.firstUtc,
    lastUtc: study.recording.lastUtc,
    correlation: study.fit.correlation,
    steps: study.recording.steps,
  },
  horizons: study.horizons,
};

const bookClient = createPhoenixHttpClient({ retries: 1, backoffMs: 1500, timeoutMs: 8_000 });

/** The live order book of one market; offline mode uses the books captured with the snapshot. */
export function loadLiveOrderbook(symbol: string): Promise<Orderbook> {
  return bookClient.getOrderbook(symbol);
}
