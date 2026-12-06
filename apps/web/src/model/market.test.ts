import { describe, expect, it } from "vitest";
import { loadRecordedSnapshot } from "../data/source.js";
import { marketSummary } from "./market.js";

const snapshot = await loadRecordedSnapshot("2026-12-05");

describe("marketSummary", () => {
  it("uses Phoenix's live band while the market is closed", () => {
    const s = marketSummary(snapshot, "NVDA", new Date("2026-12-05T21:00:00Z"));
    expect(s?.regime.regime).toBe("CLOSED");
    expect(s?.boundSource).toBe("venue-band");
    expect(s?.referenceSource).toBe("last-external-price");
    // Recorded band: 133.66 ± 6.68.
    expect(s?.bandMinUsd.toString()).toBe("126.98");
    expect(s?.bandMaxUsd.toString()).toBe("140.34");
    expect(s?.closedPeriod.reopenUtc).toEqual(new Date("2026-12-07T01:00:00Z"));
    expect(s?.maxLeverage.toString()).toBe("20");
  });

  it("returns null for a symbol outside the snapshot", () => {
    expect(marketSummary(snapshot, "BTC", new Date())).toBeNull();
  });
});
