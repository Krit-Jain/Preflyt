import { describe, expect, it } from "vitest";
import { toVenueAccounts } from "@preflyt/adapters";
import { loadRecordedSnapshot, loadSyntheticTraderState } from "../data/source.js";
import { stressAtBounds, type BandOf } from "./account.js";
import { buildCheck } from "./check.js";
import { marketSummary } from "./market.js";

// The invented example account against the 5 Dec recording, as the app shows it offline.
const snapshot = await loadRecordedSnapshot("2026-12-05");
const at = new Date(snapshot.retrievedAt);
const accounts = toVenueAccounts(
  await loadSyntheticTraderState(),
  (symbol) => snapshot.markets.find((m) => m.symbol === symbol)?.baseLotsDecimals,
);
const account = accounts[0];
if (!account) throw new Error("the example has no cross account");
const bands = new Map<string, BandOf>();
for (const p of account.positions) {
  const summary = marketSummary(snapshot, p.symbol, at);
  if (summary) bands.set(p.symbol, summary);
}

describe("the example account", () => {
  it("has a cross account and one isolated AAPL position", () => {
    expect(accounts.map((a) => [a.subaccountIndex, a.positions.map((p) => p.symbol)])).toEqual([
      [0, ["NVDA", "TSLA", "SPY"]],
      [1, ["AAPL"]],
    ]);
  });

  it("has no single liquidation price inside its bounds", () => {
    const exposures = account.positions
      .filter((p) => bands.has(p.symbol))
      .map((p) => {
        const o = buildCheck(
          snapshot,
          p.symbol,
          { kind: "wallet", position: p, synthetic: true },
          at,
        );
        return o.ok
          ? [p.symbol, o.result.verdict.closure.exposure, o.result.liquidationLabel]
          : null;
      });
    expect(exposures).toEqual([
      ["NVDA", "EXPOSED_AT_REOPEN_ONLY", "SYNTHETIC"],
      ["TSLA", "EXPOSED_AT_REOPEN_ONLY", "SYNTHETIC"],
      ["SPY", "EXPOSED_AT_REOPEN_ONLY", "SYNTHETIC"],
    ]);
  });

  it("falls to maintenance when every stock position is at its worst bound together", () => {
    const stress = stressAtBounds(account, bands);
    expect(stress.unpriced).toEqual(["SOL"]);
    expect(stress.holds).toBe(false);
    // Phoenix's published bounds: NVDA 126.98, TSLA 425.57, SPY 687.28.
    // 200 − 10 × 6.57 − 2 × 17.55 − 1.5 × 38.17 = 41.945.
    expect(stress.equityAtBoundsUsd.toFixed(3)).toBe("41.945");
    // 85.49 − (33.39 + 20.40 + 27.20) + 33.39 × 126.98/133.55 + 20.40 × 425.57/408.02
    //   + 27.20 × 687.28/725.45 = 83.294.
    expect(stress.maintenanceAtBoundsUsd.toFixed(3)).toBe("83.294");
  });
});
