import { describe, expect, it } from "vitest";
import { Dec } from "@preflyt/engine";
import { toVenueAccounts } from "@preflyt/adapters";
import { loadRecordedSnapshot, loadSyntheticTraderState } from "../data/source.js";
import { loadAllClosureDatasets } from "../data/history.js";
import type { ClosureDataset } from "./history.js";
import { factorsOf, replayVenueAccount, scenariosFrom, strictestFactors } from "./replay.js";

const published = {
  maintenanceBps: 5000,
  backstopBps: 2000,
  highRiskBps: 1000,
  upnlBps: 10000,
  cancelOrderBps: 7500,
};

function dataset(symbol: string, closures: [string, string, string][]): ClosureDataset {
  return {
    symbol,
    source: { retrievedAt: "2026-12-05T00:00:00Z" },
    closures: closures.map(([startUtc, referenceUsd, reopenUsd]) => ({
      startUtc,
      reopenUtc: "2026-12-07T01:00:00.000Z",
      referenceUsd,
      lastInternalUsd: referenceUsd,
      reopenUsd,
      markHighUsd: referenceUsd,
      markLowUsd: referenceUsd,
    })),
  };
}

describe("factorsOf and strictestFactors", () => {
  it("turns basis points into fractions", () => {
    const f = factorsOf(published);
    expect(
      [f.maintenanceFraction, f.backstopFraction, f.highRiskFraction, f.upnlFraction].map(String),
    ).toEqual(["0.5", "0.2", "0.1", "1"]);
  });

  it("takes the highest thresholds and the least uPnL credit", () => {
    const f = strictestFactors([published, { ...published, backstopBps: 2500, upnlBps: 5000 }]);
    expect(String(f?.backstopFraction)).toBe("0.25");
    expect(String(f?.upnlFraction)).toBe("0.5");
    expect(strictestFactors([])).toBeNull();
  });
});

describe("scenariosFrom", () => {
  it("joins every market's moves over the same closure, oldest first", () => {
    const scenarios = scenariosFrom([
      dataset("A", [
        ["2026-11-21T01:00:00.000Z", "100", "110"],
        ["2026-11-14T01:00:00.000Z", "100", "90"],
      ]),
      dataset("B", [["2026-11-21T01:00:00.000Z", "50", "49"]]),
    ]);
    expect(
      scenarios.map((s) => [s.startUtc.toISOString().slice(0, 10), Object.keys(s.moves)]),
    ).toEqual([
      ["2026-11-14", ["A"]],
      ["2026-11-21", ["A", "B"]],
    ]);
    expect(String(scenarios[1]?.moves["B"]?.gapFraction)).toBe("-0.02");
  });
});

describe("the example account over every past closure", async () => {
  const snapshot = await loadRecordedSnapshot("2026-12-05");
  const at = new Date(snapshot.retrievedAt);
  const accounts = toVenueAccounts(
    await loadSyntheticTraderState(),
    (s) => snapshot.markets.find((m) => m.symbol === s)?.baseLotsDecimals,
  );
  const scenarios = scenariosFrom(await loadAllClosureDatasets());
  const [cross, isolated] = accounts.map((a) => replayVenueAccount(a, snapshot, scenarios, at));

  it("replays the cross account only over closures that priced NVDA, TSLA and SPY", () => {
    expect(cross?.heldFixed).toEqual(["SOL"]);
    expect(cross?.result.sampleSize).toBe(13);
    // Worst-bound stress fails, yet no past closure came close: both are shown.
    expect(cross?.result.count).toEqual({ duringClosure: 0, atReopenOnly: 0, neither: 13 });
  });

  it("matches a hand calculation for the isolated AAPL position", () => {
    expect(isolated?.result.sampleSize).toBe(26);
    const thanksgiving = isolated?.result.outcomes.find((o) =>
      o.startUtc.toISOString().startsWith("2026-11-27"),
    );
    // Long 1 AAPL, mark 346.77, band centre 344.91. That closure: reference 358.19,
    // mark low 358.12, reopen 359.04.
    const during = new Dec("29.44")
      .plus(new Dec("344.91").times("358.12").div("358.19"))
      .minus("346.77");
    const reopen = new Dec("29.44")
      .plus(new Dec("344.91").times("359.04").div("358.19"))
      .minus("346.77");
    expect(thanksgiving?.during.equityUsd.toFixed(6)).toBe(during.toFixed(6));
    expect(thanksgiving?.reopen.equityUsd.toFixed(6)).toBe(reopen.toFixed(6));
    expect(during.toFixed(2)).toBe("27.51");
  });
});
