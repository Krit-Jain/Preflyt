import { describe, expect, it } from "vitest";
import { Dec } from "@preflyt/engine";
import { toVenueAccounts, type VenueAccount } from "@preflyt/adapters";
import { loadRecordedSnapshot, loadSyntheticTraderState } from "../data/source.js";
import { loadAllClosureDatasets } from "../data/history.js";
import { scenariosFrom } from "./replay.js";
import { summarizeExchange } from "./exchange.js";

// The invented example account against the 5 Dec recording, plus variants of its
// isolated AAPL position (mark 346.77, band 327.67 to 362.15 around 344.91).
const snapshot = await loadRecordedSnapshot("2026-12-05");
const at = new Date(snapshot.retrievedAt);
const scenarios = scenariosFrom(await loadAllClosureDatasets());
const [cross, aapl] = toVenueAccounts(
  await loadSyntheticTraderState(),
  (s) => snapshot.markets.find((m) => m.symbol === s)?.baseLotsDecimals,
);
function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("the example needs two accounts");
  return value;
}
const base = must(aapl);
const position = must(base.positions[0]);
const crossAccount = must(cross);

function variant(collateralUsd: string, liquidationPriceUsd: string): VenueAccount {
  return {
    ...base,
    effectiveCollateralUsd: collateralUsd,
    positions: [{ ...position, liquidationPriceUsd }],
  };
}
const thin = variant("10", "340");
const breached = variant("29.44", "350");
const cryptoOnly: VenueAccount = { ...crossAccount, positions: [], otherSymbols: ["SOL"] };

describe("summarizeExchange", () => {
  it("counts the example's positions as liquidatable at the reopen only", () => {
    const s = summarizeExchange([crossAccount, base], snapshot, scenarios, at);
    expect([s.accounts, s.positions, s.notionalUsd]).toEqual([2, 4, "3586.49"]);
    // Longs NVDA, SPY, AAPL: 1335.50 + 1088.18 + 346.77. Short TSLA 816.04.
    expect([s.longNotionalUsd, s.shortNotionalUsd]).toEqual(["2770.45", "816.04"]);
    // One side per market here, so the larger sides add up to the whole.
    expect(s.largerSideNotionalUsd).toBe("3586.49");
    // 1335.50 + 816.04 + 1088.18 + 346.77; every liquidation price is outside its band.
    expect(s.exposure.EXPOSED_AT_REOPEN_ONLY).toEqual({ positions: 4, notionalUsd: "3586.49" });
    expect(s.exposure.EXPOSED_DURING_CLOSURE.positions).toBe(0);
    // Gap to liquidation from the band centre: AAPL (344.91 − 325.47) / 344.91 = 5.64%,
    // NVDA (133.66 − 121.81) / 133.66 = 8.87%, SPY 10.55%, TSLA 14.45%.
    expect(s.nearestGapFraction).toBe(new Dec("344.91").minus("325.47").div("344.91").toFixed(6));
    expect(s.gapNeeded).toEqual([
      { upToFraction: "0.1", positions: 2, notionalUsd: "1682.27" },
      { upToFraction: "0.2", positions: 2, notionalUsd: "1904.22" },
      { upToFraction: "0.5", positions: 0, notionalUsd: "0.00" },
      { upToFraction: null, positions: 0, notionalUsd: "0.00" },
    ]);
    // Cross fails at its worst bounds (41.945 < 83.294). AAPL holds:
    // 29.44 + 327.67 − 346.77 = 10.34 against 8.67 × 327.67 / 346.77 = 8.19.
    expect(s.stress).toEqual({ holds: 1, fails: 1 });
    expect([s.replay.accounts, s.replay.minSample, s.replay.maxSample]).toEqual([2, 13, 26]);
    // The cross account's 13 closures are fewer than 20.
    expect([s.replay.noHistory, s.replay.thinHistory]).toEqual([0, 1]);
    expect(s.replay.worstDuring.healthy).toBe(2);
    expect(s.replay.worstClosure).toBeNull();
  });

  it("sorts liquidation prices by band and skips accounts with no stock position", () => {
    const s = summarizeExchange([thin, breached, cryptoOnly], snapshot, scenarios, at);
    expect(s.accounts).toBe(2);
    // Two longs in AAPL: the larger side is both together, 2 × 346.77.
    expect(s.largerSideNotionalUsd).toBe("693.54");
    // 340 is inside the band (above 327.67); 350 is past the band centre for a long.
    expect(s.exposure.EXPOSED_DURING_CLOSURE).toEqual({ positions: 1, notionalUsd: "346.77" });
    expect(s.exposure.ALREADY_LIQUIDATABLE).toEqual({ positions: 1, notionalUsd: "346.77" });
  });

  it("finds the past closure that would have put the most accounts below maintenance", () => {
    // Thanksgiving, thin account: 10 + 344.91 × 358.12 / 358.19 − 346.77 = 8.07,
    // below maintenance 8.67 × 344.84 / 346.77 = 8.62.
    const s = summarizeExchange([thin, base], snapshot, scenarios, at);
    expect(s.replay.worstDuring.healthy).toBe(1);
    expect(s.replay.worstDuring.liquidatable).toBe(1);
    expect(s.replay.worstClosure?.accounts).toBe(1);
    expect(s.replay.worstClosure?.notionalUsd).toBe("346.77");
  });

  it("counts accounts no past closure priced as not replayed, never as healthy", () => {
    const s = summarizeExchange([crossAccount, base], snapshot, [], at);
    expect([s.replay.accounts, s.replay.noHistory, s.replay.worstDuring.healthy]).toEqual([
      0, 2, 0,
    ]);
  });

  it("returns zeros for no accounts", () => {
    const s = summarizeExchange([], snapshot, scenarios, at);
    expect([s.accounts, s.positions, s.notionalUsd, s.replay.minSample]).toEqual([0, 0, "0.00", 0]);
  });
});
