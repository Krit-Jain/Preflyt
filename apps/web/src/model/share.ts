import {
  Dec,
  decodeReport,
  encodeReport,
  toDec,
  type DecimalInput,
  type ShareableReport,
} from "@preflyt/engine";
import type { DataMode } from "../data/source.js";
import type { CheckInput, CheckResult } from "./check.js";

/** Plain decimal text, at most 12 places, never exponent form: the report's number format. */
export function plain(value: DecimalInput, places = 12): string {
  const fixed = toDec(value, "value").toFixed(places);
  return fixed.includes(".") ? fixed.replace(/0+$/, "").replace(/\.$/, "") : fixed;
}

export function reportFor(
  symbol: string,
  result: CheckResult,
  mode: DataMode,
  capturedAt: string,
): ShareableReport {
  const { position, verdict, market, maxLeverage } = result;
  const supplied = verdict.liquidationSource === "SUPPLIED" ? verdict.liquidationPriceUsd : null;
  return {
    version: 1,
    symbol,
    side: position.side,
    entryPriceUsd: plain(position.entryPriceUsd),
    sizeBase: plain(position.sizeBase),
    collateralUsd: plain(position.collateralUsd),
    liquidationPriceUsd: supplied ? plain(supplied) : null,
    evaluatedAt: verdict.evaluatedAt.toISOString(),
    market: {
      source: mode,
      capturedAt: new Date(capturedAt).toISOString(),
      referencePriceUsd: plain(market.context.referencePriceUsd),
      boundFraction: plain(market.context.boundFraction),
      tierMaxLeverage: plain(maxLeverage),
      maintenanceFraction: plain(market.context.risk.maintenanceFraction),
    },
  };
}

export function shareFragment(report: ShareableReport): string {
  return encodeReport(report);
}

/** The check a shared report describes, to re-run against the data now on screen. */
export function inputFromReport(report: ShareableReport): CheckInput {
  if (report.liquidationPriceUsd !== null) {
    return {
      kind: "wallet",
      position: {
        symbol: report.symbol,
        side: report.side,
        sizeBase: report.sizeBase,
        entryPriceUsd: report.entryPriceUsd,
        liquidationPriceUsd: report.liquidationPriceUsd,
      },
    };
  }
  const value = new Dec(report.entryPriceUsd).times(report.sizeBase);
  return {
    kind: "manual",
    draft: {
      side: report.side,
      entryPriceUsd: report.entryPriceUsd,
      positionUsd: plain(value, 2),
      leverage: plain(value.div(report.collateralUsd), 2),
    },
  };
}

export { decodeReport };
