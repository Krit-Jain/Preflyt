import { describe, expect, it } from "vitest";
import {
  collateralForLeverage,
  liquidationPrice,
  tierForSize,
  type MarketRiskParams,
} from "./liquidation.js";

// NVDA on Phoenix, 5 Dec 2026: first tier 20x up to 31,975,443 lots (3 lot decimals),
// maintenance 5000 bps = 0.5 of initial margin.
const nvda: MarketRiskParams = {
  baseLotsDecimals: 3,
  maintenanceFraction: "0.5",
  leverageTiers: [
    { maxLeverage: 20, maxSizeBaseLots: 31_975_443 },
    { maxLeverage: 1, maxSizeBaseLots: 31_975_444 },
  ],
};

const fixed = (value: { toFixed(dp: number): string } | null, dp = 6) =>
  value === null ? null : value.toFixed(dp);

describe("tierForSize", () => {
  it("uses the first tier up to and including its size limit", () => {
    expect(tierForSize(nvda, "10").maxLeverage.toString()).toBe("20");
    expect(tierForSize(nvda, "31975.443").maxLeverage.toString()).toBe("20");
  });

  it("moves to the next tier one lot past the limit", () => {
    expect(tierForSize(nvda, "31975.444").maxLeverage.toString()).toBe("1");
  });

  it("rejects sizes beyond the last tier", () => {
    expect(() => tierForSize(nvda, "31975.445")).toThrow(RangeError);
  });
});

describe("liquidationPrice", () => {
  // f/L = 0.5 / 20 = 0.025 for every case below.

  it("long 10x at 100: (100 - 100/10) / (1 - 0.025) = 92.307692", () => {
    const position = {
      side: "long",
      entryPriceUsd: "100",
      sizeBase: "10",
      collateralUsd: "100",
    } as const;
    expect(fixed(liquidationPrice(position, nvda))).toBe("92.307692");
  });

  it("short 10x at 100: (100 + 100/10) / (1 + 0.025) = 107.317073", () => {
    const position = {
      side: "short",
      entryPriceUsd: "100",
      sizeBase: "10",
      collateralUsd: "100",
    } as const;
    expect(fixed(liquidationPrice(position, nvda))).toBe("107.317073");
  });

  it("long 20x at the recorded NVDA reference 133.66: 126.977 / 0.975 = 130.232821", () => {
    const position = {
      side: "long",
      entryPriceUsd: "133.66",
      sizeBase: "1",
      collateralUsd: "6.683",
    } as const;
    expect(fixed(liquidationPrice(position, nvda))).toBe("130.232821");
  });

  it("has no liquidation price for a fully collateralised long (1x)", () => {
    const position = {
      side: "long",
      entryPriceUsd: "100",
      sizeBase: "10",
      collateralUsd: "1000",
    } as const;
    expect(liquidationPrice(position, nvda)).toBeNull();
  });

  it("has no liquidation price for an over-collateralised long", () => {
    const position = {
      side: "long",
      entryPriceUsd: "100",
      sizeBase: "10",
      collateralUsd: "1500",
    } as const;
    expect(liquidationPrice(position, nvda)).toBeNull();
  });

  it("still has a liquidation price for a 1x short: (100 + 100) / 1.025 = 195.121951", () => {
    const position = {
      side: "short",
      entryPriceUsd: "100",
      sizeBase: "10",
      collateralUsd: "1000",
    } as const;
    expect(fixed(liquidationPrice(position, nvda))).toBe("195.121951");
  });

  it("handles a tiny position exactly", () => {
    const position = {
      side: "long",
      entryPriceUsd: "100",
      sizeBase: "0.001",
      collateralUsd: "0.01",
    } as const;
    expect(fixed(liquidationPrice(position, nvda))).toBe("92.307692");
  });

  it("rejects non-positive size or price and negative collateral", () => {
    const base = {
      side: "long",
      entryPriceUsd: "100",
      sizeBase: "10",
      collateralUsd: "100",
    } as const;
    expect(() => liquidationPrice({ ...base, sizeBase: "0" }, nvda)).toThrow(RangeError);
    expect(() => liquidationPrice({ ...base, entryPriceUsd: "-1" }, nvda)).toThrow(RangeError);
    expect(() => liquidationPrice({ ...base, collateralUsd: "-5" }, nvda)).toThrow(RangeError);
  });
});

describe("collateralForLeverage", () => {
  it("is notional divided by leverage", () => {
    expect(collateralForLeverage("133.66", "1", "20").toString()).toBe("6.683");
  });

  it("rejects leverage at or below zero", () => {
    expect(() => collateralForLeverage("100", "1", "0")).toThrow(RangeError);
  });
});
