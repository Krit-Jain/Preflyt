import { describe, expect, it } from "vitest";
import { Dec } from "./decimal.js";
import {
  initialMarginAt,
  liquidationPriceWithOrders,
  type MarginTier,
  type RestingOrder,
} from "./order-margin.js";

const TEN_X: MarginTier[] = [
  { maxLeverage: 10, maxSizeBase: "1000", limitOrderRiskFactorBps: 10_000 },
];
const MARK = new Dec(100);

function market(positionBase: number, orders: RestingOrder[] = [], tiers = TEN_X) {
  return { positionBase: new Dec(positionBase), orders, tiers, markUsd: MARK };
}

function account(effectiveCollateralUsd: number, otherMaintenanceUsd = 0) {
  return {
    effectiveCollateralUsd: new Dec(effectiveCollateralUsd),
    otherMaintenanceUsd: new Dec(otherMaintenanceUsd),
    maintenanceFraction: new Dec("0.5"),
  };
}

const order = (
  side: "bid" | "ask",
  priceUsd: string,
  sizeBase: string,
  reduceOnly = false,
): RestingOrder => ({
  side,
  priceUsd,
  sizeBase,
  reduceOnly,
});

const liq = (equity: number, m: ReturnType<typeof market>, other = 0) =>
  liquidationPriceWithOrders(account(equity, other), m)?.toFixed(4);

describe("initialMarginAt", () => {
  it("charges the position alone when there are no orders", () => {
    // 10 shares at $100 and 10x: $100.
    expect(initialMarginAt(market(10), MARK).toFixed(2)).toBe("100.00");
  });

  it("interpolates leverage between tiers and falls to 1x beyond the last", () => {
    const tiers: MarginTier[] = [
      { maxLeverage: 10, maxSizeBase: "100", limitOrderRiskFactorBps: 10_000 },
      { maxLeverage: 5, maxSizeBase: "200", limitOrderRiskFactorBps: 10_000 },
    ];
    // 150 shares sit halfway: 7.5x, so $15 000 / 7.5 = $2 000.
    expect(initialMarginAt(market(150, [], tiers), MARK).toFixed(2)).toBe("2000.00");
    // 300 shares are past every tier: 1x, $30 000.
    expect(initialMarginAt(market(300, [], tiers), MARK).toFixed(2)).toBe("30000.00");
  });

  it("adds the larger side's increase, not the sum", () => {
    // Long 10. Bid 5: exposure 15, $150 − $100 = $50. Ask 30: exposure 20, $200 − $100 = $100.
    const m = market(10, [order("bid", "90", "5"), order("ask", "110", "30")]);
    expect(initialMarginAt(m, MARK).toFixed(2)).toBe("200.00");
  });

  it("ignores an ask that only closes the long", () => {
    // Ask 15 on long 10: 15 − 10 − 10 < 0, so it adds no exposure.
    expect(initialMarginAt(market(10, [order("ask", "110", "15")]), MARK).toFixed(2)).toBe(
      "100.00",
    );
  });

  it("scales the increase by the limit-order risk factor", () => {
    const half: MarginTier[] = [
      { maxLeverage: 10, maxSizeBase: "1000", limitOrderRiskFactorBps: 5_000 },
    ];
    // Ask 30 on long 10: increase $100, half charged.
    expect(initialMarginAt(market(10, [order("ask", "110", "30")], half), MARK).toFixed(2)).toBe(
      "150.00",
    );
  });

  it("reserves the loss of an ask resting below the price", () => {
    // Reduce-only ask 10 at $95 (below the $100 mark): at $100 filling it loses 10 × $5.
    const m = market(10, [order("ask", "95", "10", true)]);
    expect(initialMarginAt(m, MARK).toFixed(2)).toBe("150.00");
    expect(initialMarginAt(m, new Dec(90)).toFixed(2)).toBe("90.00");
  });

  it("caps a long's reduce-only asks at the position and drops its reduce-only bids", () => {
    const m = market(10, [order("ask", "95", "25", true), order("bid", "105", "8", true)]);
    // Fill loss uses 10, not 25; the reduce-only bid above the mark counts as size 0.
    expect(initialMarginAt(m, MARK).toFixed(2)).toBe("150.00");
  });

  it("reserves the loss of a short's bid resting above the price", () => {
    // Short 10, bid 4 at $104 (above the mark): at $100 filling it loses 4 × $4.
    expect(initialMarginAt(market(-10, [order("bid", "104", "4")]), MARK).toFixed(2)).toBe(
      "116.00",
    );
  });
});

describe("liquidationPriceWithOrders", () => {
  it("matches the closed form when there are no orders", () => {
    // Long: 100 + 10(P − 100) < 0.5P, so P < 900 / 9.5 = 94.7368.
    expect(liq(100, market(10))).toBe("94.7368");
    // Short: 100 − 10(P − 100) < 0.5P, so P > 1100 / 10.5 = 104.7619.
    expect(liq(100, market(-10))).toBe("104.7619");
  });

  it("counts the rest of the account's maintenance", () => {
    // 100 + 10(P − 100) < 20 + 0.5P, so P < 920 / 9.5 = 96.8421.
    expect(liq(100, market(10), 20)).toBe("96.8421");
  });

  it("moves the long's liquidation up when an order widens exposure", () => {
    // Ask 30 makes IM = 2P: 200 + 10(P − 100) < P, so P < 800 / 9 = 88.8889.
    expect(liq(200, market(10, [order("ask", "110", "30")]))).toBe("88.8889");
    // Without the order: 200 + 10P − 1000 < 0.5P, so P < 84.2105.
    expect(liq(200, market(10))).toBe("84.2105");
  });

  it("drops a crossing ask's loss once the price falls below it", () => {
    // Above $95 the reserved loss never binds; below it the closed form gives 84.2105.
    expect(liq(200, market(10, [order("ask", "95", "10", true)]))).toBe("84.2105");
  });

  it("counts an order's fill loss once the price passes it, even if it rests beyond the mark now", () => {
    // Short 10, ask 5 at $102: exposure 15, so IM = 1.5P, plus 5(P − 102) above $102.
    // 100 − 10(P − 100) < 0.75P + 2.5P − 255, so P > 1355 / 13.25 = 102.2642 (above $102, so it holds).
    // Without the loss: 1100 − 10P < 0.75P, P > 102.3256.
    expect(liq(100, market(-10, [order("ask", "102", "5")]))).toBe("102.2642");
  });

  it("returns the mark when the account is already liquidatable", () => {
    // At $100: IM $150 with the reserved loss, maintenance $75 against equity $70.
    expect(liq(70, market(10, [order("ask", "95", "10", true)]))).toBe("100.0000");
  });

  it("returns null when no adverse price liquidates the account", () => {
    expect(liq(1e9, market(10))).toBeUndefined();
    expect(liq(1e9, market(-1))).toBeUndefined();
    expect(liq(100, market(0))).toBeUndefined();
  });
});
