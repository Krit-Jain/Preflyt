import { describe, expect, it } from "vitest";
import { toVenueAccounts, type VenueAccount } from "@preflyt/adapters";
import { loadRecordedSnapshot, loadSyntheticTraderState } from "../data/source.js";
import {
  checkAgainstPhoenix,
  impliedLiquidationUsd,
  marginTiersOf,
  orderAwareLiquidationUsd,
} from "./agreement.js";

const snapshot = await loadRecordedSnapshot("2026-12-05");
const accounts = toVenueAccounts(
  await loadSyntheticTraderState(),
  (s) => snapshot.markets.find((m) => m.symbol === s)?.baseLotsDecimals,
);
function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("the example needs two accounts");
  return value;
}
const isolated = must(accounts[1]);
const isolatedAapl = must(isolated.positions[0]);

describe("impliedLiquidationUsd", () => {
  it("reproduces the example's liquidation prices from its collateral and margins", () => {
    const [cross, aapl] = accounts;
    const prices = [...(cross?.positions ?? []), ...(aapl?.positions ?? [])].map((p) => {
      const account = p.symbol === "AAPL" ? aapl : cross;
      return account ? impliedLiquidationUsd(account, p)?.toFixed(2) : null;
    });
    // NVDA: 133.55 + (85.49 − 200) / (10 − 33.39 / 133.55) = 121.81.
    // TSLA: 408.02 + (85.49 − 200) / (−2 − 20.40 / 408.02) = 463.88.
    // SPY: 1088.18 / 1.5 = 725.4533; 725.4533 + (85.49 − 200) / (1.5 − 27.20 / 725.4533) = 647.156,
    // a cent above the example's 647.15, which was rounded from a mark of 725.45.
    // AAPL: 346.77 + (8.67 − 29.44) / (1 − 8.67 / 346.77) = 325.47.
    expect(prices).toEqual(["121.81", "463.88", "647.16", "325.47"]);
  });

  it("gives no price to a long whose collateral covers any fall", () => {
    const [aapl] = accounts[1]?.positions ?? [];
    const rich: VenueAccount = { ...isolated, effectiveCollateralUsd: "1000" };
    expect(aapl && impliedLiquidationUsd(rich, aapl)).toBeNull();
  });
});

describe("checkAgainstPhoenix", () => {
  it("agrees with every liquidation price in the example", () => {
    const a = checkAgainstPhoenix(accounts, snapshot.riskFactors);
    expect([a.liquidation.compared, a.liquidation.withinTenthPct]).toEqual([4, 4]);
    expect(a.liquidationWithOrders.compared).toBe(0);
    // The example has no initial or backstop margin, so nothing is compared there.
    expect([a.maintenance.compared, a.backstop.compared]).toEqual([0, 0]);
  });

  it("reports accounts with resting orders separately", () => {
    const withOrders: VenueAccount = {
      ...isolated,
      positions: [{ ...isolatedAapl, limitOrderMarginUsd: "1" }],
    };
    const a = checkAgainstPhoenix([withOrders], snapshot.riskFactors);
    expect([a.liquidation.compared, a.liquidationWithOrders.compared]).toEqual([0, 1]);
  });

  it("checks maintenance and backstop margin against the published bps of initial margin", () => {
    const base = isolated;
    const p = isolatedAapl;
    const fits: VenueAccount = {
      ...base,
      positions: [
        {
          ...p,
          initialMarginUsd: "50",
          maintenanceMarginUsd: "25",
          backstopMarginUsd: "10",
        },
      ],
    };
    const off: VenueAccount = {
      ...base,
      positions: [
        {
          ...p,
          initialMarginUsd: "50",
          maintenanceMarginUsd: "25",
          backstopMarginUsd: "20",
        },
      ],
    };
    const a = checkAgainstPhoenix([fits, off], snapshot.riskFactors);
    // 5000 bps of 50 = 25 and 2000 bps = 10; 20 is (20 − 10 − 0.01) / 10 = 0.999 off.
    expect([a.maintenance.compared, a.maintenance.withinTenthPct]).toEqual([2, 2]);
    expect([a.backstop.withinTenthPct, a.backstop.maxErrorFraction]).toEqual([1, "0.999000"]);
  });
});

describe("orderAwareLiquidationUsd", () => {
  // The isolated AAPL example: long 1 at 346.77, equity 29.44, maintenance 8.67 = 5000 bps of P / 20.
  const tiers = [{ maxLeverage: 20, maxSizeBase: "1000", limitOrderRiskFactorBps: 10_000 }];

  it("gives the closed-form price when the account has no orders", () => {
    // 29.44 + (P − 346.77) < P / 40, so P < 317.33 / 0.975 = 325.47, as the example states.
    const ours = orderAwareLiquidationUsd(isolated, isolatedAapl, tiers, 5_000);
    expect(ours?.toFixed(2)).toBe("325.47");
  });

  it("raises a long's price when a resting ask widens its exposure", () => {
    // Ask 3: exposure 2, increase 2P/20 − P/20, IM P/10, maintenance P/20.
    // 29.44 + (P − 346.77) < 0.05P, so P < 317.33 / 0.95 = 334.03.
    const ask = { side: "ask" as const, priceUsd: "360", sizeBase: "3", reduceOnly: false };
    const p = { ...isolatedAapl, orders: [ask] };
    expect(orderAwareLiquidationUsd(isolated, p, tiers, 5_000)?.toFixed(2)).toBe("334.03");
  });

  it("reads tiers only when Phoenix publishes the order risk factor", () => {
    const market = must(snapshot.markets[0]);
    const withFactor = {
      ...market,
      baseLotsDecimals: 3,
      leverageTiers: [
        { maxLeverage: 5, maxSizeBaseLots: 2_500_000, limitOrderRiskFactorBps: 10_000 },
      ],
    };
    expect(marginTiersOf(withFactor)).toEqual([
      { maxLeverage: 5, maxSizeBase: "2500", limitOrderRiskFactorBps: 10_000 },
    ]);
    const without = {
      ...withFactor,
      leverageTiers: [{ maxLeverage: 5, maxSizeBaseLots: 2_500_000 }],
    };
    expect(marginTiersOf(without)).toBeNull();
  });
});
