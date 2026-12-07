import { describe, expect, it } from "vitest";
import { loadClosureDataset } from "../data/history.js";
import { RECORDED_WEEKEND } from "../data/reopen.js";
import type { ClosureDataset } from "./history.js";
import { compareRecordedWeekend, type RecordedMarket } from "./recorded-weekend.js";

const closure = (reopenUtc: string, reopenUsd: string) => ({
  startUtc: "2026-11-01T00:00:00Z",
  reopenUtc,
  referenceUsd: "100",
  lastInternalUsd: "100",
  reopenUsd,
  markHighUsd: "101",
  markLowUsd: "99",
});

// Past jumps at the reopen: +0.5%, +2%, −1%, and one after the recording that must not count.
const dataset: ClosureDataset = {
  symbol: "AAA",
  source: { retrievedAt: "2026-12-05T00:00:00Z" },
  closures: [
    closure("2026-11-02T01:00:00Z", "100.5"),
    closure("2026-11-09T01:00:00Z", "102"),
    closure("2026-11-16T01:00:00Z", "99"),
    closure("2026-12-14T01:00:00Z", "150"),
  ],
};

const recorded: RecordedMarket = {
  symbol: "AAA",
  firstOpen: { at: "2026-12-07T01:05:01Z" },
  index: { driftFraction: 0.03, snapFraction: -0.015 },
};

describe("compareRecordedWeekend", () => {
  it("counts the past jumps smaller than the recorded one, whichever their direction", () => {
    const w = compareRecordedWeekend(recorded, ["AAA"], dataset);
    expect(w?.driftFraction.toString()).toBe("0.03");
    expect(w?.snapFraction.toString()).toBe("-0.015");
    expect(w?.reachedBound).toBe(true);
    // |0.5%| and |−1%| are smaller than |−1.5%|; |2%| is not; the December closure is later.
    expect(w?.pastCount).toBe(3);
    expect(w?.pastSmaller).toBe(2);
  });

  it("works with no past closures and when the market did not reach its bound", () => {
    const w = compareRecordedWeekend(recorded, [], null);
    expect(w?.reachedBound).toBe(false);
    expect(w?.pastCount).toBe(0);
    expect(w?.pastSmaller).toBe(0);
  });

  it("has nothing for a market missing from the recording or not reopened in it", () => {
    expect(compareRecordedWeekend(undefined, [], dataset)).toBeNull();
    expect(compareRecordedWeekend({ ...recorded, firstOpen: null }, [], dataset)).toBeNull();
  });

  it("finds NVDA's recorded jump larger than each of its 26 past ones", async () => {
    const w = compareRecordedWeekend(
      RECORDED_WEEKEND.markets.get("NVDA"),
      RECORDED_WEEKEND.reachedBound,
      await loadClosureDataset("NVDA"),
    );
    // Index 139.14 at the close, 136.05 five minutes after the reopen.
    expect(w?.snapFraction.toString()).toBe("-0.022208");
    expect(w?.reachedBound).toBe(true);
    expect(w?.pastCount).toBe(26);
    expect(w?.pastSmaller).toBe(26);
  });
});
