import { describe, expect, it } from "vitest";
import type { Candle, MarketStatsPoint } from "@preflyt/adapters";
import { loadNvdaCalendar } from "../../packages/engine/src/test-support.js";
import { buildClosureRecords } from "./closure-dataset.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const options = { settleMs: 5 * MIN, maxGapMs: 30 * MIN };

const stat = (iso: string, spot: number): MarketStatsPoint => ({
  timestamp: iso,
  mark_price: spot,
  spot_price: spot,
});

function candle(timeMs: number, markLow: number, markHigh: number): Candle {
  return {
    time: timeMs,
    open: markLow,
    high: markHigh,
    low: markLow,
    close: markHigh,
    markOpen: markLow,
    markHigh,
    markLow,
    markClose: markHigh,
    volume: 0,
    volumeQuote: 0,
    tradeCount: 0,
  };
}

// One weekend: Fri 20 Nov 20:00 EST (21 Nov 01:00Z) to Sun 22 Nov 20:00 EST (23 Nov 01:00Z).
const start = Date.parse("2026-11-21T01:00:00Z");
const reopen = Date.parse("2026-11-23T01:00:00Z");
const stats = [
  stat("2026-11-18T15:00:00Z", 140), // listing-day sample, a day before the margin
  stat("2026-11-21T00:55:00Z", 150),
  stat("2026-11-21T01:00:00Z", 150), // reference
  stat("2026-11-22T12:00:00Z", 147),
  stat("2026-11-23T00:55:00Z", 146), // last internal
  stat("2026-11-23T01:05:00Z", 141), // reopen + 5 min
  stat("2026-11-24T12:00:00Z", 142),
];
const candles = [candle(start, 145.5, 151), candle(reopen - HOUR, 146, 148)];

describe("buildClosureRecords", () => {
  it("measures the weekend inside the data's coverage and stores exact strings", () => {
    const result = buildClosureRecords(loadNvdaCalendar(), stats, candles, options);

    expect(result.firstPointUtc).toBe("2026-11-18T15:00:00.000Z");
    expect(result.lastPointUtc).toBe("2026-11-24T12:00:00.000Z");
    // Thanksgiving (26 Nov) starts after the last sample, so only one period is in range.
    expect(result.closures).toEqual([
      {
        startUtc: "2026-11-21T01:00:00.000Z",
        reopenUtc: "2026-11-23T01:00:00.000Z",
        referenceUsd: "150",
        lastInternalUsd: "146",
        reopenUsd: "141",
        markHighUsd: "151",
        markLowUsd: "145.5",
      },
    ]);
    expect(result.excluded).toEqual([]);
  });

  it("lists a period it cannot measure as excluded, with a reason", () => {
    const sparse = stats.filter((s) => s.timestamp !== "2026-11-23T01:05:00Z");
    const result = buildClosureRecords(loadNvdaCalendar(), sparse, candles, options);
    expect(result.closures).toEqual([]);
    expect(result.excluded[0]?.reason).toContain("missing");
  });

  it("returns an empty result without data", () => {
    expect(buildClosureRecords(loadNvdaCalendar(), [], [], options).closures).toEqual([]);
  });
});
