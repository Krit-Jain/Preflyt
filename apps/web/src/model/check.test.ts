import { describe, expect, it } from "vitest";
import { loadRecordedSnapshot } from "../data/source.js";
import { buildCheck, type PositionDraft } from "./check.js";

const snapshot = await loadRecordedSnapshot("2026-12-05");
// Saturday 5 Dec 2026, 16:00 ET: inside the weekend closed period.
const at = new Date("2026-12-05T21:00:00Z");
const draft: PositionDraft = {
  side: "long",
  entryPriceUsd: "133.66",
  positionUsd: "1336.6",
  leverage: "20",
};

describe("buildCheck with the recorded snapshot", () => {
  it("covers every Phoenix equity perp, labelled RECORDED", () => {
    expect(snapshot.mode).toBe("RECORDED");
    expect(snapshot.markets).toHaveLength(52);
    expect(snapshot.calendars.has("us_equities_extended")).toBe(true);
  });

  it("models a 20x NVDA long as liquidatable during the closure", () => {
    const outcome = buildCheck(snapshot, "NVDA", { kind: "manual", draft }, at);
    if (!outcome.ok) throw new Error(JSON.stringify(outcome.errors));
    const { verdict, liquidationLabel, position } = outcome.result;
    // Size 1336.6 / 133.66 = 10; collateral 1336.6 / 20 = 66.83.
    expect(position.sizeBase.toString()).toBe("10");
    expect(position.collateralUsd.toString()).toBe("66.83");
    // (133.66 − 6.683) / (1 − 0.5 / 20) = 130.23282…
    expect(verdict.liquidationPriceUsd?.toFixed(4)).toBe("130.2328");
    expect(verdict.headline).toBe("EXPOSED_DURING_CLOSURE");
    expect(liquidationLabel).toBe("MODELLED");
  });

  it("refuses leverage above the market's maximum", () => {
    const outcome = buildCheck(
      snapshot,
      "NVDA",
      { kind: "manual", draft: { ...draft, leverage: "25" } },
      at,
    );
    expect(outcome.ok ? null : outcome.errors.leverage).toBe("Phoenix allows at most 20x on NVDA.");
  });

  it("reports every invalid field", () => {
    const bad = { ...draft, entryPriceUsd: "abc", positionUsd: "0", leverage: "" };
    const outcome = buildCheck(snapshot, "NVDA", { kind: "manual", draft: bad }, at);
    expect(outcome.ok ? [] : Object.keys(outcome.errors).sort()).toEqual([
      "entryPriceUsd",
      "leverage",
      "positionUsd",
    ]);
  });

  it("uses Phoenix's own liquidation price for a wallet position, with the snapshot's label", () => {
    const position = {
      symbol: "NVDA",
      side: "long" as const,
      sizeBase: "10",
      entryPriceUsd: "133.66",
      liquidationPriceUsd: "120",
    };
    const outcome = buildCheck(snapshot, "NVDA", { kind: "wallet", position }, at);
    if (!outcome.ok) throw new Error(JSON.stringify(outcome.errors));
    // (133.66 − 120) / 133.66 = 10.2% from the centre: beyond the ±5% band.
    expect(outcome.result.verdict.headline).toBe("EXPOSED_AT_REOPEN_ONLY");
    expect(outcome.result.verdict.liquidationSource).toBe("SUPPLIED");
    expect(outcome.result.verdict.effectiveLeverage).toBeNull();
    expect(outcome.result.liquidationLabel).toBe("RECORDED");
  });

  it("does not invent a liquidation price when Phoenix reports none", () => {
    const position = {
      symbol: "NVDA",
      side: "long" as const,
      sizeBase: "1",
      entryPriceUsd: "133.66",
      liquidationPriceUsd: null,
    };
    const outcome = buildCheck(snapshot, "NVDA", { kind: "wallet", position }, at);
    expect(outcome.ok ? null : outcome.errors.market).toMatch(/no liquidation price/);
  });

  it("explains a market missing from the snapshot", () => {
    const outcome = buildCheck(snapshot, "BTC", { kind: "manual", draft }, at);
    expect(outcome.ok ? null : outcome.errors.market).toMatch(/No Phoenix data for BTC/);
  });

  it("labels Phoenix's estimate SYNTHETIC for the example account", () => {
    const position = {
      symbol: "NVDA",
      side: "long" as const,
      sizeBase: "10",
      entryPriceUsd: "133.66",
      liquidationPriceUsd: "127.04",
    };
    const outcome = buildCheck(snapshot, "NVDA", { kind: "wallet", position, synthetic: true }, at);
    expect(outcome.ok ? outcome.result.liquidationLabel : null).toBe("SYNTHETIC");
  });
});
