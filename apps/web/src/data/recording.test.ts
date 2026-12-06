import { describe, expect, it } from "vitest";
import { LATEST_RECORDING, loadRecordedSnapshot } from "./source.js";

describe("the offline recording", async () => {
  const snapshot = await loadRecordedSnapshot();

  it("is the latest capture, with a book for every stock perp", () => {
    expect(LATEST_RECORDING).toBe("2026-12-06");
    expect(snapshot.mode).toBe("RECORDED");
    expect(snapshot.markets).toHaveLength(52);
    expect(snapshot.books?.size).toBe(52);
    expect([...(snapshot.books?.keys() ?? [])].sort()).toEqual(
      snapshot.markets.map((m) => m.symbol),
    );
  });

  it("was taken while the market was closed, so the books set Phoenix's price", () => {
    const nvda = snapshot.markets.find((m) => m.symbol === "NVDA");
    expect(nvda?.commodityMetadata?.status).toBe("afterHours");
  });

  it("keeps the earlier recording for tests that were calculated from it", async () => {
    const earlier = await loadRecordedSnapshot("2026-12-05");
    expect(earlier.retrievedAt).toBe("2026-12-05T20:59:34Z");
    expect(earlier.books).toBeUndefined();
  });
});
