import { describe, expect, it } from "vitest";
import { Dec } from "./decimal.js";
import { assessClosure, closureCrossoverLeverage } from "./exposure.js";
import { liquidationPrice, type MarketRiskParams } from "./liquidation.js";

const nvda: MarketRiskParams = {
  baseLotsDecimals: 3,
  maintenanceFraction: "0.5",
  leverageTiers: [{ maxLeverage: 20, maxSizeBaseLots: 31_975_443 }],
};
const reference = "100";
const bound = "0.05";

/** Liquidation price of a 1-unit position entered at the reference price. */
const liqFor = (side: "long" | "short", collateralUsd: string) =>
  liquidationPrice({ side, entryPriceUsd: reference, sizeBase: "1", collateralUsd }, nvda);

describe("assessClosure", () => {
  it("long liquidating exactly on the band edge is exposed during closure", () => {
    // (100 - 7.375) / 0.975 = 95, the 5% band edge.
    const liq = liqFor("long", "7.375");
    expect(liq?.toString()).toBe("95");
    const result = assessClosure({
      side: "long",
      liquidationPriceUsd: liq,
      referencePriceUsd: reference,
      boundFraction: bound,
    });
    expect(result.exposure).toBe("EXPOSED_DURING_CLOSURE");
    expect(result.adverseDistanceFraction?.toString()).toBe("0.05");
    expect(result.adverseBandEdgeUsd.toString()).toBe("95");
  });

  it("long liquidating just outside the band is exposed only at reopen", () => {
    const result = assessClosure({
      side: "long",
      liquidationPriceUsd: liqFor("long", "7.376"),
      referencePriceUsd: reference,
      boundFraction: bound,
    });
    expect(result.exposure).toBe("EXPOSED_AT_REOPEN_ONLY");
  });

  it("short liquidating exactly on the band edge is exposed during closure", () => {
    // (100 + 7.625) / 1.025 = 105.
    const liq = liqFor("short", "7.625");
    expect(liq?.toString()).toBe("105");
    const result = assessClosure({
      side: "short",
      liquidationPriceUsd: liq,
      referencePriceUsd: reference,
      boundFraction: bound,
    });
    expect(result.exposure).toBe("EXPOSED_DURING_CLOSURE");
    expect(result.adverseBandEdgeUsd.toString()).toBe("105");
  });

  it("short liquidating just outside the band is exposed only at reopen", () => {
    const result = assessClosure({
      side: "short",
      liquidationPriceUsd: liqFor("short", "7.626"),
      referencePriceUsd: reference,
      boundFraction: bound,
    });
    expect(result.exposure).toBe("EXPOSED_AT_REOPEN_ONLY");
  });

  it("reports a breached liquidation price as already liquidatable", () => {
    const long = assessClosure({
      side: "long",
      liquidationPriceUsd: "101",
      referencePriceUsd: reference,
      boundFraction: bound,
    });
    const short = assessClosure({
      side: "short",
      liquidationPriceUsd: "100",
      referencePriceUsd: reference,
      boundFraction: bound,
    });
    expect(long.exposure).toBe("ALREADY_LIQUIDATABLE");
    expect(short.exposure).toBe("ALREADY_LIQUIDATABLE");
  });

  it("with a zero bound, any position with room left is exposed only at reopen", () => {
    const result = assessClosure({
      side: "long",
      liquidationPriceUsd: "99.99",
      referencePriceUsd: reference,
      boundFraction: "0",
    });
    expect(result.exposure).toBe("EXPOSED_AT_REOPEN_ONLY");
  });

  it("reports a long with no liquidation price as not liquidatable by price", () => {
    const result = assessClosure({
      side: "long",
      liquidationPriceUsd: null,
      referencePriceUsd: reference,
      boundFraction: bound,
    });
    expect(result.exposure).toBe("NOT_LIQUIDATABLE_BY_PRICE");
    expect(result.adverseDistanceFraction).toBeNull();
  });

  it("returns the full band around the reference", () => {
    const result = assessClosure({
      side: "long",
      liquidationPriceUsd: "90",
      referencePriceUsd: "133.66",
      boundFraction: bound,
    });
    expect(result.bandMinUsd.toString()).toBe("126.977");
    expect(result.bandMaxUsd.toString()).toBe("140.343");
  });

  it("rejects a bound outside [0, 1)", () => {
    const input = {
      side: "long",
      liquidationPriceUsd: "90",
      referencePriceUsd: reference,
    } as const;
    expect(() => assessClosure({ ...input, boundFraction: "-0.01" })).toThrow(RangeError);
    expect(() => assessClosure({ ...input, boundFraction: "1" })).toThrow(RangeError);
  });
});

describe("closureCrossoverLeverage", () => {
  const params = { boundFraction: bound, maintenanceFraction: "0.5", tierMaxLeverage: "20" };

  it("NVDA longs above 1 / (1 - 0.95 x 0.975) = 13.56x can be liquidated during closure", () => {
    expect(closureCrossoverLeverage("long", params).toFixed(2)).toBe("13.56");
  });

  it("NVDA shorts above 1 / (1.05 x 1.025 - 1) = 13.11x can be liquidated during closure", () => {
    expect(closureCrossoverLeverage("short", params).toFixed(2)).toBe("13.11");
  });

  it("agrees with assessClosure: the crossover position sits exactly on the band edge", () => {
    const leverage = closureCrossoverLeverage("long", params);
    const collateral = new Dec(reference).div(leverage).toString();
    expect(liqFor("long", collateral)?.toFixed(10)).toBe("95.0000000000");
  });
});
