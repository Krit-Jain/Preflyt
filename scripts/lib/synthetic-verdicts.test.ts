import { describe, expect, it } from "vitest";
import { evaluateSyntheticPositions } from "./synthetic-verdicts.js";

/**
 * Hand-calculated against the recorded NVDA market (5 Dec 2026): reference
 * 133.66, band ±6.68 (b = 0.0499776), 20x tier, maintenance 0.5, so f/L = 0.025.
 *
 *   long:  liq = (133.66 − C/q) / 0.975      short: liq = (133.66 + C/q) / 1.025
 */
const expected = {
  // C/q = 6.683  → 126.977 / 0.975 = 130.232821; distance 1/39 = 0.025641 ≤ b
  "nvda-long-20x-weekend": {
    liq: "130.232821",
    distance: "0.025641",
    closure: "EXPOSED_DURING_CLOSURE",
    headline: "EXPOSED_DURING_CLOSURE",
    regime: "CLOSED",
  },
  // C/q = 13.366 → 147.026 / 1.025 = 143.440000; distance 3/41 = 0.073171 > b
  "nvda-short-10x-weekend": {
    liq: "143.440000",
    distance: "0.073171",
    closure: "EXPOSED_AT_REOPEN_ONLY",
    headline: "EXPOSED_AT_REOPEN_ONLY",
    regime: "CLOSED",
  },
  // C/q = 26.732 → 106.928 / 0.975 = 109.669744; distance 0.179487 > b
  "nvda-long-5x-weekend": {
    liq: "109.669744",
    distance: "0.179487",
    closure: "EXPOSED_AT_REOPEN_ONLY",
    headline: "EXPOSED_AT_REOPEN_ONLY",
    regime: "CLOSED",
  },
  // C/q = 9.547143 → 124.112857 / 0.975 = 127.295238; distance 1/21 = 0.047619 ≤ b
  "nvda-long-14x-weekend": {
    liq: "127.295238",
    distance: "0.047619",
    closure: "EXPOSED_DURING_CLOSURE",
    headline: "EXPOSED_DURING_CLOSURE",
    regime: "CLOSED",
  },
  // C/q = 6.683 → 140.343 / 1.025 = 136.920000; distance 1/41 = 0.024390 ≤ b; Wednesday
  "nvda-short-20x-midweek": {
    liq: "136.920000",
    distance: "0.024390",
    closure: "EXPOSED_DURING_CLOSURE",
    headline: "EXPOSED_CONTINUOUS",
    regime: "EXTERNAL",
  },
} as const;

describe("synthetic positions against the recorded NVDA market", async () => {
  const results = await evaluateSyntheticPositions();

  it("covers all five fixture positions", () => {
    expect(results.map((r) => r.position.id).sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(results.map((r) => [r.position.id, r] as const))("%s", (id, { verdict }) => {
    const want = expected[id as keyof typeof expected];
    expect(verdict.liquidationPriceUsd?.toFixed(6)).toBe(want.liq);
    expect(verdict.closure.adverseDistanceFraction?.toFixed(6)).toBe(want.distance);
    expect(verdict.closure.exposure).toBe(want.closure);
    expect(verdict.headline).toBe(want.headline);
    expect(verdict.regime.regime).toBe(want.regime);
    expect(verdict.liquidationSource).toBe("MODELLED");
  });
});
