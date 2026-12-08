import { describe, expect, it } from "vitest";
import { Dec } from "./decimal.js";
import { replayAccount, tierFor, type ReplayAccount, type Scenario } from "./replay.js";

// Phoenix's published risk factors for its stock perps: maintenance, backstop and
// high-risk thresholds at 50 %, 20 % and 10 % of initial margin.
const factors = {
  maintenanceFraction: "0.5",
  backstopFraction: "0.2",
  highRiskFraction: "0.1",
  upnlFraction: "1",
};

// A: long 10 at 100, maintenance 25 (notional 1 000 / 20 × 0.5), band 95–105.
// B: short 5 at 200, maintenance 25, band 190–210.
const account: ReplayAccount = {
  equityUsd: "100",
  otherMaintenanceUsd: "0",
  lines: [
    {
      symbol: "A",
      side: "long",
      sizeBase: "10",
      markUsd: "100",
      referenceUsd: "100",
      maintenanceUsd: "25",
      band: { minUsd: "95", maxUsd: "105" },
      factors,
    },
    {
      symbol: "B",
      side: "short",
      sizeBase: "5",
      markUsd: "200",
      referenceUsd: "200",
      maintenanceUsd: "25",
      band: { minUsd: "190", maxUsd: "210" },
      factors,
    },
  ],
};

function scenario(day: number, moves: Scenario["moves"]): Scenario {
  return {
    startUtc: new Date(Date.UTC(2026, 10, day)),
    reopenUtc: new Date(Date.UTC(2026, 10, day + 2)),
    moves,
  };
}

const m = (maxDownFraction: string, maxUpFraction: string, gapFraction: string) => ({
  maxDownFraction,
  maxUpFraction,
  gapFraction,
});

const scenarios: Scenario[] = [
  // During: A 97 (−30), B 204 (−20) → equity 50 > maintenance 24.25 + 25.5 = 49.75.
  // Reopen: A 90 (−100), B 240 (−200) → equity −200.
  scenario(1, { A: m("0.03", "0.01", "-0.10"), B: m("0", "0.02", "0.20") }),
  // During: A 94 clamped to the band at 95 (−50), B 200 (0) → equity 50 > 23.75 + 25.
  // Reopen: A 98 (−20), B 198 (+10) → equity 90 > 24.5 + 24.75.
  scenario(8, { A: m("0.06", "0", "-0.02"), B: m("0.01", "0", "-0.01") }),
  // During: A 95 (−50), B 208 (−40) → equity 10. Initial margins 47.5 and 52, so
  // backstop 9.5 + 10.4 = 19.9 and high risk 9.95: backstop tier.
  // Reopen: A 92 (−80), B 206 (−30) → equity −10.
  scenario(15, { A: m("0.055", "0", "-0.08"), B: m("0", "0.04", "0.03") }),
  // B was not listed yet: not a complete scenario for this account.
  scenario(22, { A: m("0.01", "0.01", "0") }),
];

describe("tierFor", () => {
  const t = { maintenanceUsd: new Dec(50), backstopUsd: new Dec(20), highRiskUsd: new Dec(10) };
  it("is conservative at every threshold", () => {
    expect(tierFor(new Dec("50.01"), t)).toBe("healthy");
    expect(tierFor(new Dec(50), t)).toBe("liquidatable");
    expect(tierFor(new Dec(20), t)).toBe("backstop");
    expect(tierFor(new Dec(10), t)).toBe("highRisk");
    expect(tierFor(new Dec(0), t)).toBe("underwater");
    expect(tierFor(new Dec(-5), t)).toBe("underwater");
  });
});

describe("replayAccount", () => {
  const result = replayAccount(account, scenarios);

  it("replays only closures that priced every position", () => {
    expect(result.sampleSize).toBe(3);
    expect(result.incomplete).toHaveLength(1);
    expect(result.incomplete[0]?.missing).toEqual(["B"]);
  });

  it("moves every position together during the closure, inside today's bounds", () => {
    const [first, second, third] = result.outcomes;
    expect(first?.during.equityUsd.toString()).toBe("50");
    expect(first?.during.maintenanceUsd.toString()).toBe("49.75");
    expect(first?.during.tier).toBe("healthy");
    expect(second?.during.equityUsd.toString()).toBe("50");
    expect(second?.during.tier).toBe("healthy");
    expect(third?.during.equityUsd.toString()).toBe("10");
    expect(third?.during.backstopUsd.toString()).toBe("19.9");
    expect(third?.during.tier).toBe("backstop");
  });

  it("applies the reopen gap from the band centre, with no bound", () => {
    const [first, second, third] = result.outcomes;
    expect(first?.reopen.equityUsd.toString()).toBe("-200");
    expect(first?.reopen.tier).toBe("underwater");
    expect(second?.reopen.equityUsd.toString()).toBe("90");
    expect(second?.reopen.tier).toBe("healthy");
    expect(third?.reopen.equityUsd.toString()).toBe("-10");
  });

  it("counts the first channel that reached liquidation", () => {
    expect(result.count).toEqual({ duringClosure: 1, atReopenOnly: 1, neither: 1 });
    expect(result.worst.duringClosure).toBe("backstop");
    expect(result.worst.atReopen).toBe("underwater");
  });

  it("discounts favourable moves by the market's uPnL factor", () => {
    const halved = replayAccount(
      {
        ...account,
        lines: account.lines.map((l) => ({ ...l, factors: { ...factors, upnlFraction: "0.5" } })),
      },
      [scenarios[1] as Scenario],
    );
    // B's +10 at reopen counts as +5.
    expect(halved.outcomes[0]?.reopen.equityUsd.toString()).toBe("85");
  });

  it("measures from the band centre when the mark has already moved", () => {
    const drifted = replayAccount(
      {
        ...account,
        lines: [{ ...(account.lines[0] as ReplayAccount["lines"][number]), markUsd: "98" }],
      },
      [scenario(1, { A: m("0", "0", "-0.10") })],
    );
    // Reopen at 100 × 0.9 = 90, a loss of 8 per share from today's mark of 98.
    expect(drifted.outcomes[0]?.reopen.equityUsd.toString()).toBe("20");
  });

  it("reports an account that is already at its maintenance", () => {
    const breached = replayAccount({ ...account, equityUsd: "50" }, scenarios);
    expect(breached.now.tier).toBe("liquidatable");
  });

  it("keeps other positions' maintenance fixed", () => {
    const withOther = replayAccount(
      { ...account, otherMaintenanceUsd: "10", otherFactors: factors },
      [scenarios[1] as Scenario],
    );
    expect(withOther.outcomes[0]?.during.maintenanceUsd.toString()).toBe("58.75");
  });

  it("handles an account with no history at all", () => {
    const none = replayAccount(account, []);
    expect(none.sampleSize).toBe(0);
    expect(none.count).toEqual({ duringClosure: 0, atReopenOnly: 0, neither: 0 });
    expect(none.worst.duringClosure).toBeNull();
  });
});

describe("replayAccount with resting orders", () => {
  // Long 10 at a $100 mark, 10x, a reduce-only ask of 10 resting at $95. At $100 the ask would
  // fill at a $50 loss, so Phoenix's initial margin is 100 + 50 = 150 and maintenance 75.
  const line = {
    symbol: "A",
    side: "long" as const,
    sizeBase: "10",
    markUsd: "100",
    referenceUsd: "100",
    maintenanceUsd: "75",
    band: { minUsd: "90", maxUsd: "110" },
    factors,
  };
  const orderMargin = {
    orders: [{ side: "ask" as const, priceUsd: "95", sizeBase: "10", reduceOnly: true }],
    tiers: [{ maxLeverage: 10, maxSizeBase: "1000", limitOrderRiskFactorBps: 10_000 }],
  };
  const dip: Scenario = {
    startUtc: new Date("2026-11-27T01:00:00Z"),
    reopenUtc: new Date("2026-11-30T01:00:00Z"),
    moves: { A: { maxDownFraction: "0.03", maxUpFraction: "0", gapFraction: "0" } },
  };
  const run = (withOrders: boolean) =>
    replayAccount(
      {
        equityUsd: "100",
        otherMaintenanceUsd: "0",
        lines: [withOrders ? { ...line, orderMargin } : line],
      },
      [dip],
    ).outcomes[0]?.during;

  it("agrees with the reported maintenance at today's mark", () => {
    const now = replayAccount(
      { equityUsd: "100", otherMaintenanceUsd: "0", lines: [{ ...line, orderMargin }] },
      [],
    ).now;
    expect(now.maintenanceUsd.toFixed(2)).toBe("75.00");
  });

  it("recomputes the order's margin at the closure's price instead of scaling it", () => {
    // At $97 equity is 100 − 30 = 70. Scaled: 75 × 0.97 = 72.75, liquidatable.
    // Order-aware: IM = 97 + 10 × (97 − 95) = 117, maintenance 58.5, healthy.
    expect([run(false)?.maintenanceUsd.toFixed(2), run(false)?.tier]).toEqual([
      "72.75",
      "liquidatable",
    ]);
    expect([run(true)?.maintenanceUsd.toFixed(2), run(true)?.tier]).toEqual(["58.50", "healthy"]);
  });
});
