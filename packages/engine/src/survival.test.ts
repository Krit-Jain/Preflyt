import { describe, expect, it } from "vitest";
import type { ClosureObservation } from "./closures.js";
import { Dec } from "./decimal.js";
import {
  adverseDistanceAtLeverage,
  countCrossings,
  integerLeverageGrid,
  survivableLeverage,
} from "./survival.js";

const risk = { maintenanceFraction: "0.5", tierMaxLeverage: "20" };

function obs(maxDown: string, maxUp: string, gap: string, day: number): ClosureObservation {
  const zero = new Dec(0);
  return {
    startUtc: new Date(Date.UTC(2026, 10, day)),
    reopenUtc: new Date(Date.UTC(2026, 10, day + 2)),
    referenceUsd: new Dec(100),
    lastInternalUsd: new Dec(100),
    reopenUsd: new Dec(100).times(new Dec(1).plus(gap)),
    markHighUsd: new Dec(100),
    markLowUsd: new Dec(100),
    driftFraction: zero,
    snapFraction: zero,
    gapFraction: new Dec(gap),
    maxUpFraction: new Dec(maxUp),
    maxDownFraction: new Dec(maxDown),
  };
}

// Four closures. Long view: (maxDown, gap); short view: (maxUp, gap).
const history = [
  obs("0.03", "0.01", "-0.01", 1),
  obs("0.01", "0.02", "-0.09", 8),
  obs("0.00", "0.04", "0.02", 15),
  obs("0.05", "0.00", "-0.06", 22),
];

describe("adverseDistanceAtLeverage", () => {
  it("long: 1 - (1 - 1/l) / (1 - f/L)", () => {
    expect(adverseDistanceAtLeverage("long", "20", risk).toFixed(6)).toBe("0.025641");
    expect(adverseDistanceAtLeverage("long", "10", risk).toFixed(6)).toBe("0.076923");
  });

  it("short: (1 + 1/l) / (1 + f/L) - 1", () => {
    expect(adverseDistanceAtLeverage("short", "20", risk).toFixed(6)).toBe("0.024390");
    expect(adverseDistanceAtLeverage("short", "10", risk).toFixed(6)).toBe("0.073171");
  });
});

describe("countCrossings", () => {
  it("20x long: two crossed during the closure, one more only at reopen", () => {
    const c = countCrossings("long", adverseDistanceAtLeverage("long", "20", risk), history);
    expect(c).toMatchObject({ sampleSize: 4, duringClosure: 2, atReopenOnly: 1, total: 3 });
  });

  it("10x long: none during the closure, one at reopen", () => {
    const c = countCrossings("long", adverseDistanceAtLeverage("long", "10", risk), history);
    expect(c).toMatchObject({ duringClosure: 0, atReopenOnly: 1, total: 1 });
  });

  it("20x short: one during the closure, none at reopen", () => {
    const c = countCrossings("short", adverseDistanceAtLeverage("short", "20", risk), history);
    expect(c).toMatchObject({ duringClosure: 1, atReopenOnly: 0, total: 1 });
  });

  it("reports the date range and flags a sample below the minimum", () => {
    const c = countCrossings("long", new Dec("0.5"), history, 20);
    expect(c.fromUtc?.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(c.toUtc?.toISOString()).toBe("2026-11-24T00:00:00.000Z");
    expect(c.isSufficient).toBe(false);
    expect(countCrossings("long", new Dec("0.5"), history, 4).isSufficient).toBe(true);
  });

  it("handles an empty history", () => {
    const c = countCrossings("long", new Dec("0.1"), []);
    expect(c).toMatchObject({ sampleSize: 0, total: 0, fromUtc: null, toUtc: null });
    expect(c.isSufficient).toBe(false);
  });
});

describe("survivableLeverage", () => {
  // Long crossings by leverage: 1-8x none; 9-11x one (8.87x reopen); 12-18x two
  // (11.98x reopen); 19-20x three (18.43x during closure).
  it("finds the highest grid leverage within each allowed share of crossings", () => {
    const result = survivableLeverage("long", history, {
      ...risk,
      leverageGrid: integerLeverageGrid(20),
      keepFractions: ["1", "0.75", "0.5"],
    });
    expect(result.map((r) => [r.keepFraction.toString(), r.leverage?.toString() ?? null])).toEqual([
      ["1", "8"],
      ["0.75", "11"],
      ["0.5", "18"],
    ]);
  });

  it("returns null leverage when there is no history", () => {
    const result = survivableLeverage("long", [], {
      ...risk,
      leverageGrid: integerLeverageGrid(20),
      keepFractions: ["0.9"],
    });
    expect(result[0]?.leverage).toBeNull();
  });
});

describe("integerLeverageGrid", () => {
  it("lists 1x to the max in whole steps", () => {
    expect(integerLeverageGrid(5).map(String)).toEqual(["1", "2", "3", "4", "5"]);
  });
});
