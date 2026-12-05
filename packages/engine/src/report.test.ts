import { describe, expect, it } from "vitest";
import {
  MAX_REPORT_FRAGMENT_LENGTH,
  ReportFormatError,
  decodeReport,
  encodeReport,
  type ShareableReport,
} from "./report.js";

const report: ShareableReport = {
  version: 1,
  symbol: "NVDA",
  side: "long",
  entryPriceUsd: "133.66",
  sizeBase: "10",
  collateralUsd: "66.83",
  liquidationPriceUsd: null,
  evaluatedAt: "2026-12-05T14:00:00.000Z",
  market: {
    source: "RECORDED",
    capturedAt: "2026-12-05T13:55:00.000Z",
    referencePriceUsd: "133.66",
    boundFraction: "0.05",
    tierMaxLeverage: "20",
    maintenanceFraction: "0.5",
  },
};

/** Encodes arbitrary JSON the way encodeReport does, to build tampered links. */
const rawFragment = (value: unknown) =>
  btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

describe("encodeReport and decodeReport", () => {
  it("round-trips a report exactly", () => {
    expect(decodeReport(encodeReport(report))).toEqual(report);
  });

  it("keeps a supplied liquidation price", () => {
    const supplied = { ...report, liquidationPriceUsd: "127.5" };
    expect(decodeReport(encodeReport(supplied)).liquidationPriceUsd).toBe("127.5");
  });

  it("produces a URL-safe fragment well under the length limit", () => {
    const fragment = encodeReport(report);
    expect(fragment).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(fragment.length).toBeLessThan(MAX_REPORT_FRAGMENT_LENGTH);
  });

  it("accepts a leading # as copied from the address bar", () => {
    expect(decodeReport(`#${encodeReport(report)}`)).toEqual(report);
  });
});

describe("decodeReport rejects", () => {
  const cases: [string, unknown][] = [
    ["an unknown version", { ...report, version: 2 }],
    ["an unknown side", { ...report, side: "sideways" }],
    ["a negative size", { ...report, sizeBase: "-1" }],
    ["a zero entry price", { ...report, entryPriceUsd: "0" }],
    ["an exponent-form number", { ...report, collateralUsd: "1e3" }],
    ["a malformed symbol", { ...report, symbol: "NVDA/../x" }],
    ["an invalid time", { ...report, evaluatedAt: "yesterday" }],
    ["an unlabelled market snapshot", { ...report, market: { ...report.market, source: "GUESS" } }],
    ["a band of 100% or more", { ...report, market: { ...report.market, boundFraction: "1" } }],
    ["an extra field", { ...report, note: "<script>" }],
    ["a missing field", { ...report, market: undefined }],
  ];

  it.each(cases)("%s", (_, value) => {
    expect(() => decodeReport(rawFragment(value))).toThrow(ReportFormatError);
  });

  it("text that is not base64 JSON", () => {
    expect(() => decodeReport("!!!")).toThrow(ReportFormatError);
    expect(() => decodeReport(rawFragment("just a string"))).toThrow(ReportFormatError);
  });

  it("a fragment over the length limit, before decoding it", () => {
    expect(() => decodeReport("A".repeat(MAX_REPORT_FRAGMENT_LENGTH + 1))).toThrow(/too long/);
  });
});
