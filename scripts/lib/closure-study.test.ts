import { describe, expect, it } from "vitest";
import { Dec, observationFromRecord as toObservation } from "@preflyt/engine";
import {
  anticipation,
  channelTable,
  gapsBeyondBand,
  quantile,
  type MarketHistory,
} from "./closure-study.js";

const record = (lastInternal: string, reopen: string, high: string, low: string) => ({
  startUtc: "2026-11-21T01:00:00.000Z",
  reopenUtc: "2026-11-23T01:00:00.000Z",
  referenceUsd: "100",
  lastInternalUsd: lastInternal,
  reopenUsd: reopen,
  markHighUsd: high,
  markLowUsd: low,
});

// Band 1/10 = 10%; f/L = 0.5/10 = 0.05.
const market: MarketHistory = {
  symbol: "TEST",
  risk: { tierMaxLeverage: "10", maintenanceFraction: "0.5" },
  closures: [
    // Drift +3%, gap +4%, mark +4.5% / −1%.
    toObservation(record("103", "104", "104.5", "99")),
    // Drift −2%, gap −12% (beyond the band), mark 0% / −3%.
    toObservation(record("98", "88", "100", "97")),
  ],
};

describe("observationFromRecord", () => {
  it("derives the same fractions observeClosure defines", () => {
    const o = market.closures[0];
    expect(o?.driftFraction.toString()).toBe("0.03");
    expect(o?.gapFraction.toString()).toBe("0.04");
    expect(o?.snapFraction.toFixed(6)).toBe("0.009709"); // 104 / 103 − 1
    expect(o?.maxUpFraction.toString()).toBe("0.045");
    expect(o?.maxDownFraction.toString()).toBe("0.01");
  });
});

describe("quantile", () => {
  const values = ["3", "1", "2"].map((v) => new Dec(v));
  it("uses the nearest rank", () => {
    expect(quantile(values, 0.5)?.toString()).toBe("2");
    expect(quantile(values, 0.9)?.toString()).toBe("3");
  });
  it("returns null for an empty sample", () => {
    expect(quantile([], 0.5)).toBeNull();
  });
});

describe("study measures", () => {
  it("counts reopen moves that went beyond the band", () => {
    expect(gapsBeyondBand([market])).toBe(1);
  });

  it("measures how much of the reopen move was priced in before reopen", () => {
    const result = anticipation([market], new Dec("0.01"));
    expect(result.sampleSize).toBe(2);
    expect(result.sameDirection).toBe(2);
    // Shares 0.75 and 1/6; the nearest-rank median of two is the lower.
    expect(result.medianShare?.toFixed(4)).toBe("0.1667");
  });

  it("splits crossings by channel and skips leverage the market does not allow", () => {
    // 10x long liquidates 5.26% down: only the −12% reopen reaches it.
    // 10x short liquidates 4.76% up: the +4.5% mark and +4% gap fall short.
    expect(channelTable([market], [10, 20])).toEqual([
      { leverage: 10, side: "long", markets: 1, sampleSize: 2, duringClosure: 0, atReopenOnly: 1 },
      { leverage: 10, side: "short", markets: 1, sampleSize: 2, duringClosure: 0, atReopenOnly: 0 },
      { leverage: 20, side: "long", markets: 0, sampleSize: 0, duringClosure: 0, atReopenOnly: 0 },
      { leverage: 20, side: "short", markets: 0, sampleSize: 0, duringClosure: 0, atReopenOnly: 0 },
    ]);
  });
});
