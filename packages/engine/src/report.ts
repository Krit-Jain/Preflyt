import type { Side } from "./liquidation.js";

/**
 * A position check that can travel in a URL fragment. It carries the inputs and
 * the market snapshot they were checked against, so the receiver sees the same
 * result and can compare it with live data. The fragment is never sent to a server.
 */
export interface ShareableReport {
  readonly version: 1;
  readonly symbol: string;
  readonly side: Side;
  readonly entryPriceUsd: string;
  readonly sizeBase: string;
  readonly collateralUsd: string;
  /** A venue-reported liquidation price, or null when Preflyt models it. */
  readonly liquidationPriceUsd: string | null;
  readonly evaluatedAt: string;
  readonly market: ReportMarketSnapshot;
}

export interface ReportMarketSnapshot {
  /** Provenance of these market values when the report was made. */
  readonly source: "LIVE" | "RECORDED";
  readonly capturedAt: string;
  readonly referencePriceUsd: string;
  readonly boundFraction: string;
  readonly tierMaxLeverage: string;
  readonly maintenanceFraction: string;
}

/** Far above a real report (about 400 characters); bounds the work done on a pasted link. */
export const MAX_REPORT_FRAGMENT_LENGTH = 2_000;

export class ReportFormatError extends Error {
  override readonly name = "ReportFormatError";
}

const DECIMAL = /^(0|[1-9]\d{0,14})(\.\d{1,18})?$/;
const SYMBOL = /^[A-Z0-9]{1,12}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

const REPORT_KEYS = [
  "version",
  "symbol",
  "side",
  "entryPriceUsd",
  "sizeBase",
  "collateralUsd",
  "liquidationPriceUsd",
  "evaluatedAt",
  "market",
];
const MARKET_KEYS = [
  "source",
  "capturedAt",
  "referencePriceUsd",
  "boundFraction",
  "tierMaxLeverage",
  "maintenanceFraction",
];

export function encodeReport(report: ShareableReport): string {
  const bytes = new TextEncoder().encode(JSON.stringify(report));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Parses an untrusted fragment; throws ReportFormatError on anything but a valid report. */
export function decodeReport(fragment: string): ShareableReport {
  const body = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  if (body.length > MAX_REPORT_FRAGMENT_LENGTH) throw new ReportFormatError("report link too long");
  if (!/^[A-Za-z0-9_-]+$/.test(body)) throw new ReportFormatError("report link is malformed");

  let value: unknown;
  try {
    const binary = atob(body.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new ReportFormatError("report link is malformed");
  }
  return validate(value);
}

function record(value: unknown, keys: readonly string[], what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new ReportFormatError(`${what} is not an object`);
  const actual = Object.keys(value);
  if (actual.length !== keys.length || !keys.every((k) => actual.includes(k)))
    throw new ReportFormatError(`${what} has missing or unexpected fields`);
  return value as Record<string, unknown>;
}

function match(value: unknown, pattern: RegExp, name: string): string {
  if (typeof value !== "string" || !pattern.test(value))
    throw new ReportFormatError(`${name} is invalid`);
  return value;
}

function positive(value: unknown, name: string): string {
  const text = match(value, DECIMAL, name);
  if (!/[1-9]/.test(text)) throw new ReportFormatError(`${name} must be greater than zero`);
  return text;
}

function time(value: unknown, name: string): string {
  const text = match(value, ISO_UTC, name);
  if (Number.isNaN(Date.parse(text))) throw new ReportFormatError(`${name} is invalid`);
  return text;
}

function validate(value: unknown): ShareableReport {
  const r = record(value, REPORT_KEYS, "report");
  if (r["version"] !== 1) throw new ReportFormatError("unsupported report version");
  if (r["side"] !== "long" && r["side"] !== "short") throw new ReportFormatError("side is invalid");
  const m = record(r["market"], MARKET_KEYS, "market snapshot");
  if (m["source"] !== "LIVE" && m["source"] !== "RECORDED")
    throw new ReportFormatError("market snapshot source is invalid");

  const boundFraction = positive(m["boundFraction"], "boundFraction");
  if (!boundFraction.startsWith("0.")) throw new ReportFormatError("boundFraction must be below 1");
  const maintenanceFraction = positive(m["maintenanceFraction"], "maintenanceFraction");
  if (!maintenanceFraction.startsWith("0."))
    throw new ReportFormatError("maintenanceFraction must be below 1");

  return {
    version: 1,
    symbol: match(r["symbol"], SYMBOL, "symbol"),
    side: r["side"],
    entryPriceUsd: positive(r["entryPriceUsd"], "entryPriceUsd"),
    sizeBase: positive(r["sizeBase"], "sizeBase"),
    collateralUsd: match(r["collateralUsd"], DECIMAL, "collateralUsd"),
    liquidationPriceUsd:
      r["liquidationPriceUsd"] === null
        ? null
        : positive(r["liquidationPriceUsd"], "liquidationPriceUsd"),
    evaluatedAt: time(r["evaluatedAt"], "evaluatedAt"),
    market: {
      source: m["source"],
      capturedAt: time(m["capturedAt"], "capturedAt"),
      referencePriceUsd: positive(m["referencePriceUsd"], "referencePriceUsd"),
      boundFraction,
      tierMaxLeverage: positive(m["tierMaxLeverage"], "tierMaxLeverage"),
      maintenanceFraction,
    },
  };
}
