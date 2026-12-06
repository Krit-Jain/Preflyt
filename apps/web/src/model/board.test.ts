import { describe, expect, it } from "vitest";
import { loadRecordedSnapshot } from "../data/source.js";
import { boardRows, weekendTrack } from "./board.js";
import type { ClosureDataset } from "./history.js";

const snapshot = await loadRecordedSnapshot("2026-12-05");
const rows = boardRows(snapshot, new Date(snapshot.retrievedAt));
const row = (symbol: string) => {
  const r = rows.find((x) => x.symbol === symbol);
  if (!r) throw new Error(`no ${symbol}`);
  return r;
};

describe("boardRows on the 5 Dec recording", () => {
  it("covers every equity market with Phoenix's live band", () => {
    expect(rows).toHaveLength(52);
    expect(rows.every((r) => r.boundSource === "venue-band")).toBe(true);
  });

  it("measures the closed-market move from the last real price", () => {
    // NVDA: mark 133.55 against 133.66 = −0.0823%; bound 6.68 / 133.66 = 4.998%.
    const nvda = row("NVDA");
    expect(nvda.moveFraction.times(100).toFixed(4)).toBe("-0.0823");
    expect(nvda.boundUse.toFixed(3)).toBe("0.016");
    expect(nvda.boundDiffers).toBe(false);
  });

  it("flags SNDK, whose live bound is about 10% while its 15x leverage implies 6.67%", () => {
    const sndk = row("SNDK");
    expect(sndk.documentedFraction.times(100).toFixed(2)).toBe("6.67");
    // 9.83 / 98.38 = 9.99%.
    expect(sndk.boundFraction.times(100).toFixed(2)).toBe("9.99");
    expect(sndk.boundDiffers).toBe(true);
    expect(rows.filter((r) => r.boundDiffers).map((r) => r.symbol)).toEqual(["SNDK"]);
  });
});

describe("weekendTrack", () => {
  const dataset: ClosureDataset = {
    symbol: "TEST",
    source: { retrievedAt: "2026-12-05T00:00:00Z" },
    closures: [
      // Weekend price 102 led the reopen at 102.2: closer to the weekend, within 0.5% of it.
      c("100", "102", "102.2"),
      // Weekend price drifted to 101; reopen came back to 100.1: closer to Friday.
      c("100", "101", "100.1"),
      // Exactly halfway (100 → 101, reopen 100.5): a tie counts as not closer.
      c("100", "101", "100.5"),
    ],
  };

  it("counts reopens closer to Phoenix's weekend price, with ties not counted", () => {
    expect(weekendTrack(dataset)).toEqual({
      sampleSize: 3,
      closerToWeekend: 1,
      // |102.2 − 102| = 0.2% ✓; |100.1 − 101| = 0.9% ✗; |100.5 − 101| = 0.5% ✓ (edge counts).
      nearWeekend: 2,
      // |102.2 − 100| ✗; |100.1 − 100| = 0.1% ✓; |100.5 − 100| = 0.5% ✓.
      nearFriday: 2,
    });
  });

  it("handles a market with no closures", () => {
    expect(weekendTrack({ ...dataset, closures: [] }).sampleSize).toBe(0);
  });
});

function c(referenceUsd: string, lastInternalUsd: string, reopenUsd: string) {
  return {
    startUtc: "2026-11-28T01:00:00Z",
    reopenUtc: "2026-11-30T01:00:00Z",
    referenceUsd,
    lastInternalUsd,
    reopenUsd,
    markHighUsd: lastInternalUsd,
    markLowUsd: referenceUsd,
  };
}
