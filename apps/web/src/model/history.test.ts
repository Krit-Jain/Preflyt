import { describe, expect, it } from "vitest";
import { Dec } from "@preflyt/engine";
import { historyFor, leverageTable, type ClosureDataset } from "./history.js";

const record = (lastInternal: string, reopen: string, high: string, low: string, day: string) => ({
  startUtc: `2026-11-${day}T01:00:00.000Z`,
  reopenUtc: `2026-11-${day}T23:00:00.000Z`,
  referenceUsd: "100",
  lastInternalUsd: lastInternal,
  reopenUsd: reopen,
  markHighUsd: high,
  markLowUsd: low,
});

const dataset: ClosureDataset = {
  symbol: "TEST",
  source: { retrievedAt: "2026-12-05T15:21:31.741Z" },
  closures: [
    // Mark −1% / +4.5% while closed; reopened +4%.
    record("103", "104", "104.5", "99", "14"),
    // Mark −3% while closed; reopened −12%.
    record("98", "88", "100", "97", "21"),
  ],
};

describe("historyFor", () => {
  it("splits each past closure by the channel that would have crossed", () => {
    const view = historyFor(dataset, "long", new Dec("0.05"));
    expect(
      view.rows.map((r) => [r.closureAdverse.toString(), r.reopenAdverse.toString(), r.crossed]),
    ).toEqual([
      ["0.01", "-0.04", null],
      ["0.03", "0.12", "reopen"],
    ]);
    expect(view.count).toMatchObject({
      sampleSize: 2,
      duringClosure: 0,
      atReopenOnly: 1,
      isSufficient: false,
    });
  });

  it("counts a closure crossed during the closure once, not again at reopen", () => {
    const view = historyFor(dataset, "short", new Dec("0.04"));
    // Short: +4.5% while closed reaches 4%; the +4% reopen would too, but it is counted once.
    expect(view.rows.map((r) => r.crossed)).toEqual(["during", null]);
    expect(view.count.total).toBe(1);
  });
});

describe("leverageTable", () => {
  it("lists common leverage up to the maximum with past crossings for a fresh long", () => {
    const risk = { maintenanceFraction: "0.5", tierMaxLeverage: "10" };
    // f/L = 0.05. Liquidation distance: 5x 15.79%, 8x 7.89%, 10x 5.26%; only the −12% reopen reaches 8x and 10x.
    expect(leverageTable(dataset, "long", risk, new Dec(10))).toEqual([
      { leverage: 2, duringClosure: 0, atReopenOnly: 0, sampleSize: 2 },
      { leverage: 3, duringClosure: 0, atReopenOnly: 0, sampleSize: 2 },
      { leverage: 5, duringClosure: 0, atReopenOnly: 0, sampleSize: 2 },
      { leverage: 8, duringClosure: 0, atReopenOnly: 1, sampleSize: 2 },
      { leverage: 10, duringClosure: 0, atReopenOnly: 1, sampleSize: 2 },
    ]);
  });
});
