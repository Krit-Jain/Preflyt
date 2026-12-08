import { describe, expect, it } from "vitest";
import { Dec } from "@preflyt/engine";
import type { VenueAccount } from "@preflyt/adapters";
import { stopReach, stressAtBounds } from "./account.js";

// Synthetic account in the shape toVenueAccounts returns.
const account: VenueAccount = {
  subaccountIndex: 0,
  riskState: "healthy",
  effectiveCollateralUsd: "500",
  maintenanceMarginUsd: "45.12",
  positions: [
    {
      symbol: "NVDA",
      side: "long",
      sizeBase: "10",
      entryPriceUsd: "133.66",
      liquidationPriceUsd: "127.04",
      positionValueUsd: "1338.2",
      maintenanceMarginUsd: "33.42",
      stopLossPriceUsd: "125.5",
    },
    {
      symbol: "TSLA",
      side: "short",
      sizeBase: "2",
      entryPriceUsd: "400",
      liquidationPriceUsd: "420.5",
      positionValueUsd: "800",
      maintenanceMarginUsd: "20",
      stopLossPriceUsd: "412",
    },
    {
      symbol: "SOL",
      side: "long",
      sizeBase: "3",
      entryPriceUsd: "150",
      liquidationPriceUsd: null,
      positionValueUsd: "450",
      maintenanceMarginUsd: "4.5",
      stopLossPriceUsd: null,
    },
  ],
  otherSymbols: ["BTC"],
};

const band = (mark: string, min: string, max: string) => ({
  markUsd: new Dec(mark),
  bandMinUsd: new Dec(min),
  bandMaxUsd: new Dec(max),
});
// NVDA: last real price 133.66 with ±5% bounds; TSLA: 400 with ±5%.
const markets = new Map([
  ["NVDA", band("133.82", "126.977", "140.343")],
  ["TSLA", band("400", "380", "420")],
]);

describe("stressAtBounds", () => {
  const stress = stressAtBounds(account, markets);

  it("moves every stock position to its worst bound at once", () => {
    const [nvda, tsla] = stress.lines;
    // Long: 10 × (126.977 − 133.82) = −68.43. Short: 2 × (400 − 420) = −40.
    expect(nvda?.boundUsd.toString()).toBe("126.977");
    expect(nvda?.pnlChangeUsd.toString()).toBe("-68.43");
    expect(tsla?.boundUsd.toString()).toBe("420");
    expect(tsla?.pnlChangeUsd.toString()).toBe("-40");
  });

  it("scales each position's maintenance with its price", () => {
    // 33.42 × 126.977 / 133.82 = 31.71104; 20 × 420 / 400 = 21.
    expect(stress.lines[0]?.maintenanceAtBoundUsd.toFixed(5)).toBe("31.71104");
    expect(stress.lines[1]?.maintenanceAtBoundUsd.toString()).toBe("21");
  });

  it("compares account equity with maintenance at the bounds", () => {
    // 500 − 68.43 − 40 = 391.57; 45.12 − 33.42 + 31.71104 − 20 + 21 = 44.41104.
    expect(stress.equityAtBoundsUsd.toString()).toBe("391.57");
    expect(stress.maintenanceAtBoundsUsd.toFixed(5)).toBe("44.41104");
    expect(stress.holds).toBe(true);
  });

  it("holds positions without a closed-market band at today's price and names them", () => {
    expect(stress.lines.map((l) => l.symbol)).toEqual(["NVDA", "TSLA"]);
    // Unsized positions (BTC) are named too.
    expect(stress.unpriced).toEqual(["BTC", "SOL"]);
  });

  it("fails when the combined move uses up the collateral", () => {
    const thin = stressAtBounds({ ...account, effectiveCollateralUsd: "150" }, markets);
    // 150 − 108.43 = 41.57, below 44.41 maintenance.
    expect(thin.equityAtBoundsUsd.toString()).toBe("41.57");
    expect(thin.holds).toBe(false);
  });

  it("treats equity exactly at maintenance as liquidatable", () => {
    const edge = stressAtBounds(
      {
        ...account,
        effectiveCollateralUsd: "70",
        maintenanceMarginUsd: "20",
        positions: account.positions.slice(1, 2),
      },
      markets,
    );
    // 70 − 40 = 30; maintenance 20 − 20 + 21 = 21: holds. At 61, equity 21 = maintenance.
    expect(edge.holds).toBe(true);
    const atEdge = stressAtBounds(
      {
        ...account,
        effectiveCollateralUsd: "61",
        maintenanceMarginUsd: "20",
        positions: account.positions.slice(1, 2),
      },
      markets,
    );
    expect(atEdge.holds).toBe(false);
  });
});

describe("stopReach", () => {
  const nvda = band("133.82", "126.977", "140.343");

  it("says a long's stop below the lower bound cannot be reached while closed", () => {
    expect(stopReach("long", new Dec("125.5"), nvda)).toBe("beyond");
  });

  it("says a stop on the bound itself can be reached", () => {
    expect(stopReach("long", new Dec("126.977"), nvda)).toBe("inside");
    expect(stopReach("short", new Dec("140.343"), nvda)).toBe("inside");
  });

  it("mirrors the rule for shorts", () => {
    expect(stopReach("short", new Dec("138"), nvda)).toBe("inside");
    expect(stopReach("short", new Dec("141"), nvda)).toBe("beyond");
  });
});

describe("stressAtBounds with resting orders", () => {
  // Long 10 at a $100 mark, 10x; a reduce-only ask of 10 at $95 makes Phoenix's margin
  // 100 + 10 × 5 = 150 now (maintenance 75). Equity 100; the long's bound is $97.
  const withOrders: VenueAccount = {
    subaccountIndex: 0,
    riskState: "healthy",
    effectiveCollateralUsd: "100",
    maintenanceMarginUsd: "75",
    otherSymbols: [],
    positions: [
      {
        symbol: "A",
        side: "long",
        sizeBase: "10",
        entryPriceUsd: "100",
        liquidationPriceUsd: null,
        positionValueUsd: "1000",
        maintenanceMarginUsd: "75",
        stopLossPriceUsd: null,
        orders: [{ side: "ask", priceUsd: "95", sizeBase: "10", reduceOnly: true }],
      },
    ],
  };
  const band = { markUsd: new Dec(100), bandMinUsd: new Dec(97), bandMaxUsd: new Dec(103) };

  it("scales the reported maintenance when the market's tiers are unknown", () => {
    // Equity 70 against 75 × 0.97 = 72.75.
    const s = stressAtBounds(withOrders, new Map([["A", band]]));
    expect([s.maintenanceAtBoundsUsd.toFixed(2), s.holds]).toEqual(["72.75", false]);
  });

  it("recomputes it with Phoenix's order-aware rule when they are known", () => {
    // IM at $97 = 97 + 10 × (97 − 95) = 117; maintenance 58.5 < equity 70.
    const tiers = [{ maxLeverage: 10, maxSizeBase: "1000", limitOrderRiskFactorBps: 10_000 }];
    const known = { ...band, marginTiers: tiers, maintenanceFraction: new Dec("0.5") };
    const s = stressAtBounds(withOrders, new Map([["A", known]]));
    expect([s.maintenanceAtBoundsUsd.toFixed(2), s.holds]).toEqual(["58.50", true]);
  });
});
