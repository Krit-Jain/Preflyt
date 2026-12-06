import { describe, expect, it } from "vitest";
import { Dec } from "@preflyt/engine";
import { loadRecordedSnapshot } from "../data/source.js";
import { buildCheck } from "./check.js";
import { crossoverFor, probePrice } from "./explore.js";
import { marketSummary } from "./market.js";

const snapshot = await loadRecordedSnapshot("2026-12-05");
const at = new Date("2026-12-05T21:00:00Z");
const draft = {
  side: "long" as const,
  entryPriceUsd: "133.66",
  positionUsd: "1336.6",
  leverage: "20",
};

function manual() {
  const o = buildCheck(snapshot, "NVDA", { kind: "manual", draft }, at);
  if (!o.ok) throw new Error("check failed");
  return o.result;
}

describe("probePrice for a typed position", () => {
  it("is liquidated where equity falls to maintenance, matching the liquidation price", () => {
    // Equity 66.83 + 10 × (130 − 133.66) = 30.23; maintenance 10 × 130 × 0.5 / 20 = 32.5.
    const below = probePrice(manual(), new Dec(130));
    expect(below.equityUsd?.toString()).toBe("30.23");
    expect(below.maintenanceUsd?.toString()).toBe("32.5");
    expect(below.liquidated).toBe(true);
    expect(below.insideBounds).toBe(true);

    // Equity 40.23; maintenance 32.75.
    const above = probePrice(manual(), new Dec(131));
    expect(above.liquidated).toBe(false);
    expect(above.moveFraction.toFixed(6)).toBe("-0.019901"); // 131 / 133.66 − 1
  });

  it("agrees with the modelled liquidation price at the boundary", () => {
    const result = manual();
    const liq = result.verdict.liquidationPriceUsd;
    if (!liq) throw new Error("no liquidation price");
    expect(probePrice(result, liq).liquidated).toBe(true);
    expect(probePrice(result, liq.plus("0.01")).liquidated).toBe(false);
  });

  it("knows when a price is outside the bounds", () => {
    expect(probePrice(manual(), new Dec(125)).insideBounds).toBe(false);
  });
});

describe("probePrice for a wallet position", () => {
  it("compares with Phoenix's estimate and reports no margin figures", () => {
    const position = {
      symbol: "NVDA",
      side: "short" as const,
      sizeBase: "2",
      entryPriceUsd: "133.66",
      liquidationPriceUsd: "139",
    };
    const o = buildCheck(snapshot, "NVDA", { kind: "wallet", position }, at);
    if (!o.ok) throw new Error("check failed");
    expect(probePrice(o.result, new Dec(139)).liquidated).toBe(true);
    expect(probePrice(o.result, new Dec("138.99")).liquidated).toBe(false);
    expect(probePrice(o.result, new Dec(139)).equityUsd).toBeNull();
  });
});

describe("crossoverFor", () => {
  it("matches the verdict's crossover for NVDA's first tier", () => {
    const summary = marketSummary(snapshot, "NVDA", at);
    if (!summary) throw new Error("no summary");
    expect(crossoverFor(summary, "long").toFixed(6)).toBe(
      manual().verdict.crossoverLeverage.toFixed(6),
    );
  });
});
