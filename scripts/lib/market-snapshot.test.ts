import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { MarketStats, MarketView } from "@preflyt/adapters";
import { nextDelayMs, toSnapshotRow } from "./market-snapshot.js";

const dir = fileURLToPath(new URL("../../fixtures/phoenix/2026-12-05/", import.meta.url));
const load = <T>(name: string) => JSON.parse(readFileSync(`${dir}${name}`, "utf8")) as T;
const nvdaStats = (): MarketStats => {
  const { markets } = load<{ markets: MarketStats[] }>("markets-stats-latest.json");
  const found = markets.find((m) => m.symbol === "NVDA");
  if (!found) throw new Error("NVDA missing from stats fixture");
  return found;
};

describe("toSnapshotRow", () => {
  it("extracts the closed-period state from a recorded NVDA market", () => {
    const row = toSnapshotRow(
      load<MarketView>("market-NVDA.json"),
      nvdaStats(),
      new Date("2026-12-05T14:00:00Z"),
    );

    expect(row).toMatchObject({
      recordedAt: "2026-12-05T14:00:00.000Z",
      symbol: "NVDA",
      status: "afterHours",
      isAfterHours: true,
      isReopen: false,
      lastKnownIndexPriceUsd: "133.660",
      afterHoursRadiusUsd: "6.680",
      markBandMinUsd: "126.980",
      markBandMaxUsd: "140.340",
      nextTransitionUtc: "2026-12-07T01:00:00Z",
    });
    expect(row.markPriceUsd).toBeGreaterThan(0);
    expect(row.oraclePriceUsd).toBeGreaterThan(0);
    expect(row.statsTimestampMs).toBeGreaterThan(0);
  });

  it("records nulls rather than guessing when session metadata is absent", () => {
    const market = { ...load<MarketView>("market-NVDA.json"), commodityMetadata: null };
    const row = toSnapshotRow(market, nvdaStats(), new Date(0));

    expect(row.status).toBeNull();
    expect(row.markBandMinUsd).toBeNull();
  });
});

describe("nextDelayMs", () => {
  const options = { baseIntervalMs: 300_000, burstIntervalMs: 15_000, burstWindowMs: 1_200_000 };
  const reopen = new Date("2026-12-07T01:00:00Z");

  it("uses the base interval far from a transition", () => {
    expect(nextDelayMs(new Date("2026-12-06T12:00:00Z"), [reopen], options)).toBe(300_000);
  });

  it("uses the burst interval inside the window, on both sides of the transition", () => {
    expect(nextDelayMs(new Date("2026-12-07T00:45:00Z"), [reopen], options)).toBe(15_000);
    expect(nextDelayMs(new Date("2026-12-07T01:20:00Z"), [reopen], options)).toBe(15_000);
  });

  it("returns to the base interval just outside the window", () => {
    expect(nextDelayMs(new Date("2026-12-07T01:20:01Z"), [reopen], options)).toBe(300_000);
  });
});
