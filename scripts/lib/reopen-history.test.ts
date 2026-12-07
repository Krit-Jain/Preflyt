import { describe, expect, it } from "vitest";
import { againstHistory } from "./reopen-history.js";
import type { MarketReopen } from "./reopen-study.js";

const market = (symbol: string, snapFraction: number | null): MarketReopen => ({
  symbol,
  fridayIndexUsd: "100",
  boundFraction: 0.1,
  closedSamples: 1,
  outsideBand: 0,
  maxBoundUse: 0.5,
  atBoundSamples: 0,
  lastClosed: { at: "2026-12-07T00:59:00Z", markUsd: 100, indexUsd: 100 },
  firstOpen:
    snapFraction === null ? null : { at: "2026-12-07T01:05:00Z", markUsd: 100, indexUsd: 100 },
  weekendMoveFraction: 0,
  reopenFromFridayFraction: null,
  reopenFromWeekendFraction: null,
  index: snapFraction === null ? null : { gapFraction: 0, driftFraction: 0, snapFraction },
});

describe("againstHistory", () => {
  it("compares each recorded jump with the market's own past and with every market's", () => {
    const past = new Map([
      ["AAA", [0.01, 0.02]],
      ["BBB", [0.005, 0.03]],
      ["CCC", []],
    ]);
    const r = againstHistory(
      [market("AAA", -0.025), market("BBB", 0.02), market("CCC", 0.04), market("DDD", null)],
      past,
    );
    expect(r).toEqual({
      pastClosures: 4,
      // CCC has no past closure and DDD did not reopen.
      marketsWithHistory: 2,
      // AAA's 2.5% beats 1% and 2%; BBB's 2% does not beat 3%.
      largerThanOwnHistory: ["AAA"],
      // 0.005, 0.01, 0.02, 0.03: median 0.015, largest 0.03.
      pastMedianAbsSnapFraction: 0.015,
      pastLargestAbsSnapFraction: 0.03,
      largerThanAnyPast: ["CCC"],
    });
  });

  it("has nothing to compare without history", () => {
    expect(againstHistory([market("AAA", 0.01)], new Map())).toEqual({
      pastClosures: 0,
      marketsWithHistory: 0,
      largerThanOwnHistory: [],
      pastMedianAbsSnapFraction: null,
      pastLargestAbsSnapFraction: null,
      largerThanAnyPast: [],
    });
  });
});
