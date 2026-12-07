import { describe, expect, it } from "vitest";
import type { MarketSnapshotRow } from "./market-snapshot.js";
import { median, openSession, studyMarket, summarizeReopen } from "./reopen-study.js";

// Friday index 100, bound ±5 (5%), band 95 to 105.
const closed = (at: string, mark: number, symbol = "AAA"): MarketSnapshotRow => ({
  recordedAt: at,
  symbol,
  status: "afterHours",
  isAfterHours: true,
  isReopen: false,
  lastKnownIndexPriceUsd: "100.00",
  afterHoursRadiusUsd: "5.00",
  markBandMinUsd: "95.00",
  markBandMaxUsd: "105.00",
  executionBandMinUsd: "95.00",
  executionBandMaxUsd: "105.00",
  markPriceUsd: mark,
  oraclePriceUsd: mark,
  statsTimestampMs: Date.parse(at),
  nextTransitionUtc: "2026-12-07T01:00:00Z",
});

const open = (at: string, mark: number, symbol = "AAA"): MarketSnapshotRow => ({
  ...closed(at, mark, symbol),
  status: "active",
  isAfterHours: false,
  lastKnownIndexPriceUsd: null,
  afterHoursRadiusUsd: "0.000",
  markBandMinUsd: null,
  markBandMaxUsd: null,
  executionBandMinUsd: null,
  executionBandMaxUsd: null,
});

const T0 = "2026-12-06T00:00:00Z";
const T1 = "2026-12-06T12:00:00Z";
const T2 = "2026-12-07T00:59:00Z";
const T3 = "2026-12-07T01:05:00Z";

describe("studyMarket", () => {
  it("measures the drift, the bound used and the reopen against both references", () => {
    // Mark 102, then 104.95 (99% of the bound), then 103 at the close; opens at 101.
    const m = studyMarket([closed(T0, 102), closed(T1, 104.95), closed(T2, 103), open(T3, 101)]);
    expect(m).toMatchObject({
      symbol: "AAA",
      boundFraction: 0.05,
      closedSamples: 3,
      outsideBand: 0,
      maxBoundUse: 0.99,
      atBoundSamples: 1,
      lastClosed: { at: T2, markUsd: 103, indexUsd: 103 },
      firstOpen: { at: T3, markUsd: 101, indexUsd: 101 },
      weekendMoveFraction: 0.03,
      reopenFromFridayFraction: 0.01,
      // 101 / 103 − 1 = −0.0194174757…
      reopenFromWeekendFraction: -0.019417,
    });
  });

  it("measures the index separately from the mark, as the closure study does", () => {
    // Index 102 at the close against a mark of 103; index 100.98 after the reopen.
    const m = studyMarket([
      { ...closed(T2, 103), oraclePriceUsd: 102 },
      { ...open(T3, 101), oraclePriceUsd: 100.98 },
    ]);
    // Gap 100.98 / 100 − 1; drift 102 / 100 − 1; snap 100.98 / 102 − 1 = −0.01.
    expect(m?.index).toEqual({ gapFraction: 0.0098, driftFraction: 0.02, snapFraction: -0.01 });
  });

  it("counts a mark outside the band, on either side", () => {
    const m = studyMarket([closed(T0, 94.99), closed(T1, 105.01), closed(T2, 105)]);
    expect(m?.outsideBand).toBe(2);
    expect(m?.atBoundSamples).toBe(3);
    expect(m?.firstOpen).toBeNull();
    expect(m?.reopenFromWeekendFraction).toBeNull();
    expect(m?.index).toBeNull();
  });

  it("treats a short-side move the same as a long-side one", () => {
    const m = studyMarket([closed(T0, 95.05), open(T3, 96)]);
    expect(m?.maxBoundUse).toBe(0.99);
    expect(m?.weekendMoveFraction).toBe(-0.0495);
  });

  it("has nothing to say about a market that was never closed", () => {
    expect(studyMarket([open(T3, 100)])).toBeNull();
    expect(studyMarket([])).toBeNull();
  });

  it("stops at a second closure after the reopen", () => {
    const m = studyMarket([closed(T0, 101), open(T3, 100), closed("2026-12-08T01:00:00Z", 104)]);
    expect(m?.closedSamples).toBe(1);
    expect(m?.lastClosed.markUsd).toBe(101);
  });
});

describe("openSession", () => {
  it("reports the open statuses and whether bands were still published", () => {
    const rows = [closed(T2, 101), open(T3, 100), { ...open(T3, 100), markBandMinUsd: "95" }];
    expect(openSession(rows)).toEqual({
      samples: 2,
      statuses: ["active"],
      withBands: 1,
      isReopenTrue: 0,
    });
  });
});

describe("summarizeReopen", () => {
  it("counts which reference the open was nearer to and finds the largest reopen move", () => {
    const markets = [
      // Drifted to 103, opened at 101: Friday (1 away) nearer than the weekend (2 away).
      studyMarket([closed(T2, 103, "AAA"), open(T3, 101, "AAA")]),
      // Drifted to 98, opened at 97.5: the weekend (0.5 away) nearer than Friday (2.5 away).
      studyMarket([closed(T2, 98, "BBB"), open(T3, 97.5, "BBB")]),
      // Drifted to 102, opened at 101: equally near, counted for neither.
      studyMarket([closed(T2, 102, "CCC"), open(T3, 101, "CCC")]),
      // Reached the bound and never reopened in the recording.
      studyMarket([closed(T2, 105, "DDD")]),
    ].filter((m) => m !== null);
    const s = summarizeReopen(markets);
    expect(s).toMatchObject({
      markets: 4,
      closedSamples: 4,
      outsideBand: 0,
      reachedBound: ["DDD"],
      reopened: 3,
      fridayNearer: 1,
      weekendNearer: 1,
      // Weekend moves 0.03, −0.02, 0.02, 0.05: median 0.025.
      medianWeekendMoveFraction: 0.025,
      largestReopenFromWeekend: { symbol: "AAA", fraction: -0.019417 },
      maxReopenGapMs: 6 * 60_000,
    });
    // |101/103 − 1| 0.019417, |97.5/98 − 1| 0.005102, |101/102 − 1| 0.009804: median 0.009804.
    expect(s.medianAbsReopenFromWeekendFraction).toBe(0.009804);
    // |0.01|, |−0.025|, |0.01|: median 0.01.
    expect(s.medianAbsReopenFromFridayFraction).toBe(0.01);
    // Index equals mark here. Gaps 0.01, −0.025, 0.01 all reach 1%; drifts 0.03, −0.02, 0.02
    // go the same way; AAA and CCC went further than the reopen. Shares 3, 0.8, 2: median 2.
    expect(s.index).toEqual({
      medianAbsGapFraction: 0.01,
      medianAbsSnapFraction: 0.009804,
      largestSnap: { symbol: "AAA", fraction: -0.019417 },
      pricedIn: { considered: 3, sameDirection: 3, overshot: 2, medianShare: 2 },
    });
  });

  it("is empty for no markets", () => {
    expect(summarizeReopen([])).toMatchObject({
      markets: 0,
      reopened: 0,
      largestReopenFromWeekend: null,
      maxReopenGapMs: null,
      medianWeekendMoveFraction: null,
      index: {
        medianAbsGapFraction: null,
        largestSnap: null,
        pricedIn: { considered: 0, sameDirection: 0, overshot: 0, medianShare: null },
      },
    });
  });
});

describe("median", () => {
  it("takes the middle value, or the mean of the two middle values", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});
