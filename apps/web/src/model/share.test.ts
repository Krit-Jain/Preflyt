import { describe, expect, it } from "vitest";
import { Dec, decodeReport } from "@preflyt/engine";
import { loadRecordedSnapshot } from "../data/source.js";
import { buildCheck } from "./check.js";
import { inputFromReport, plain, reportFor, shareFragment } from "./share.js";

const snapshot = await loadRecordedSnapshot("2026-12-05");
const at = new Date("2026-12-05T21:00:00Z");

describe("plain", () => {
  it("never uses exponent form and trims zeros", () => {
    expect(plain(new Dec("0.0000001"))).toBe("0.0000001");
    expect(plain(new Dec("6.68").div("133.66"))).toBe("0.04997755499");
    expect(plain(new Dec("20"))).toBe("20");
  });
});

describe("share links", () => {
  it("restore a typed position from its link", () => {
    const draft = {
      side: "short" as const,
      entryPriceUsd: "133.66",
      positionUsd: "1000",
      leverage: "8",
    };
    const outcome = buildCheck(snapshot, "NVDA", { kind: "manual", draft }, at);
    if (!outcome.ok) throw new Error("check failed");
    const report = reportFor("NVDA", outcome.result, snapshot.mode, snapshot.retrievedAt);
    const restored = decodeReport(shareFragment(report));

    expect(restored.market).toMatchObject({
      source: "RECORDED",
      tierMaxLeverage: "20",
      referencePriceUsd: "133.66",
    });
    expect(restored.liquidationPriceUsd).toBeNull();
    expect(inputFromReport(restored)).toEqual({ kind: "manual", draft });
  });

  it("restore a wallet position with Phoenix's liquidation price", () => {
    const position = {
      symbol: "NVDA",
      side: "long" as const,
      sizeBase: "10",
      entryPriceUsd: "133.66",
      liquidationPriceUsd: "120",
    };
    const outcome = buildCheck(snapshot, "NVDA", { kind: "wallet", position }, at);
    if (!outcome.ok) throw new Error("check failed");
    const restored = decodeReport(
      shareFragment(reportFor("NVDA", outcome.result, "LIVE", snapshot.retrievedAt)),
    );
    expect(inputFromReport(restored)).toEqual({ kind: "wallet", position });
  });
});
