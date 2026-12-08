import { describe, expect, it } from "vitest";
import { Dec } from "./decimal.js";
import { scaleOrderLevels, type ScaleOrderInput } from "./scale-order.js";

const base: ScaleOrderInput = {
  lowerUsd: new Dec(100),
  upperUsd: new Dec(110),
  orderCount: 5,
  priceBias: 0,
  sizeBias: 0,
  totalBaseLots: 1000,
  baseLotsDecimals: 3,
  tickUsd: new Dec("0.01"),
};

const prices = (input: ScaleOrderInput) =>
  scaleOrderLevels(input).levels.map((l) => l.priceUsd.toFixed(2));
const lots = (input: ScaleOrderInput) => scaleOrderLevels(input).levels.map((l) => l.sizeBaseLots);

describe("scaleOrderLevels", () => {
  it("spaces an even ladder evenly and splits the size evenly", () => {
    expect(prices(base)).toEqual(["100.00", "102.50", "105.00", "107.50", "110.00"]);
    // 1 lot each, then 995 shared equally: 199 + 1 = 200.
    expect(lots(base)).toEqual([200, 200, 200, 200, 200]);
    expect(scaleOrderLevels(base).levels[0]?.sizeBase.toString()).toBe("0.2");
  });

  it("clusters toward the upper price with a positive price bias, and mirrors it", () => {
    // t^(1/2) at t = 0, ¼, ½, ¾, 1: 0, 0.5, 0.7071, 0.8660, 1.
    expect(prices({ ...base, priceBias: 1 })).toEqual([
      "100.00",
      "105.00",
      "107.07",
      "108.66",
      "110.00",
    ]);
    // 1 − (1 − t)^(1/2): 0, 0.1340, 0.2929, 0.5, 1.
    expect(prices({ ...base, priceBias: -1 })).toEqual([
      "100.00",
      "101.34",
      "102.93",
      "105.00",
      "110.00",
    ]);
  });

  it("snaps an exact half tick the way Phoenix's form does", () => {
    // 21.06 + 0.37 × 0.5 is 21.245 exactly, but 21.2449… in floating point, as Phoenix computes it.
    const input = { ...base, lowerUsd: new Dec("21.06"), upperUsd: new Dec("21.43"), priceBias: 1 };
    expect(prices(input)).toEqual(["21.06", "21.24", "21.32", "21.38", "21.43"]);
  });

  it("ramps size with the size bias and gives the remainder to the heaviest level", () => {
    // Weights 2t: 0, 0.5, 1, 1.5, 2 (sum 5). 995 × w / 5 floored: 0, 99, 199, 298, 398 (994);
    // the last lot goes to the heaviest level. Plus 1 each: 1, 100, 200, 299, 400.
    expect(lots({ ...base, sizeBias: 1 })).toEqual([1, 100, 200, 299, 400]);
  });

  it("merges levels that land on the same tick", () => {
    // 100, 100.005→100.01, 100.01, 100.015→100.02, 100.02: three ticks, weights 1, 2, 2.
    const preview = scaleOrderLevels({ ...base, upperUsd: new Dec("100.02") });
    expect(preview.levels.map((l) => l.priceUsd.toFixed(2))).toEqual([
      "100.00",
      "100.01",
      "100.02",
    ]);
    // 997 × 1/5, 2/5, 2/5 floored: 199, 398, 398 (995); the 2 left go to the two heaviest.
    expect(preview.levels.map((l) => l.sizeBaseLots)).toEqual([200, 400, 400]);
    expect(preview.mergedLevels).toBe(true);
  });

  it("cuts the order count when the size cannot give each order one lot", () => {
    const preview = scaleOrderLevels({ ...base, totalBaseLots: 3 });
    expect(preview.levels.map((l) => [l.priceUsd.toFixed(2), l.sizeBaseLots])).toEqual([
      ["100.00", 1],
      ["105.00", 1],
      ["110.00", 1],
    ]);
    expect(preview.reducedForSize).toBe(true);
  });

  it("returns no ladder for an empty range or size", () => {
    expect(scaleOrderLevels({ ...base, upperUsd: new Dec(100) }).levels).toEqual([]);
    expect(scaleOrderLevels({ ...base, totalBaseLots: 1 }).levels).toEqual([]);
  });
});
