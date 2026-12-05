import {
  collateralForLeverage,
  Dec,
  evaluatePosition,
  type EvaluatedPosition,
  type PositionVerdict,
  type Side,
} from "@preflyt/engine";
import { toMarketContext, type PhoenixMarketContext, type VenuePosition } from "@preflyt/adapters";
import { calendarIdOf, type DataMode, type MarketSnapshot } from "../data/source.js";

/** What a trader types in: the way order forms ask, by value and leverage. */
export interface PositionDraft {
  readonly side: Side;
  readonly entryPriceUsd: string;
  readonly positionUsd: string;
  readonly leverage: string;
}

export type CheckInput =
  | { readonly kind: "manual"; readonly draft: PositionDraft }
  | {
      readonly kind: "wallet";
      readonly position: VenuePosition;
      /** The invented example account: its numbers are labelled SYNTHETIC. */
      readonly synthetic?: boolean;
    };

export interface CheckResult {
  readonly market: PhoenixMarketContext;
  readonly maxLeverage: Dec;
  readonly position: EvaluatedPosition;
  readonly verdict: PositionVerdict;
  /** MODELLED for a typed position; the snapshot's label for Phoenix's own estimate. */
  readonly liquidationLabel: "MODELLED" | "SYNTHETIC" | DataMode;
  /** Mark price at retrieval, labelled with the snapshot's mode. */
  readonly markUsd: Dec;
}

export type CheckOutcome =
  | { readonly ok: true; readonly result: CheckResult }
  | {
      readonly ok: false;
      readonly errors: Partial<Record<keyof PositionDraft | "market", string>>;
    };

const NUMBER = /^\d+(\.\d+)?$/;

function parsePositive(value: string): Dec | null {
  const trimmed = value.trim();
  if (!NUMBER.test(trimmed)) return null;
  const parsed = new Dec(trimmed);
  return parsed.gt(0) ? parsed : null;
}

export function buildCheck(
  snapshot: MarketSnapshot,
  symbol: string,
  input: CheckInput,
  at: Date,
): CheckOutcome {
  const view = snapshot.markets.find((m) => m.symbol === symbol);
  const calendar = view ? snapshot.calendars.get(calendarIdOf(view)) : undefined;
  const stats = snapshot.stats.get(symbol);
  const firstTier = view?.leverageTiers[0];
  if (!view || !calendar || !stats || !firstTier)
    return { ok: false, errors: { market: `No Phoenix data for ${symbol} in this snapshot.` } };

  const market = toMarketContext(view, calendar, stats.mark_price);
  const maxLeverage = new Dec(firstTier.maxLeverage);
  const base = { market, maxLeverage, markUsd: new Dec(stats.mark_price) };

  if (input.kind === "wallet") {
    const p = input.position;
    if (p.liquidationPriceUsd === null)
      return {
        ok: false,
        errors: { market: "Phoenix reports no liquidation price for this position." },
      };
    // Cross margin: Phoenix's estimate covers the whole account, so no collateral is attributed.
    const position = { ...p, collateralUsd: "0" };
    return {
      ok: true,
      result: {
        ...base,
        position,
        verdict: evaluatePosition(position, market.context, at),
        liquidationLabel: input.synthetic ? "SYNTHETIC" : snapshot.mode,
      },
    };
  }

  const { draft } = input;
  const entry = parsePositive(draft.entryPriceUsd);
  const value = parsePositive(draft.positionUsd);
  const leverage = parsePositive(draft.leverage);
  const errors: Partial<Record<keyof PositionDraft, string>> = {};
  if (!entry) errors.entryPriceUsd = "Enter a price above zero.";
  if (!value) errors.positionUsd = "Enter a position value above zero.";
  if (!leverage) errors.leverage = "Enter leverage above zero.";
  else if (leverage.gt(maxLeverage))
    errors.leverage = `Phoenix allows at most ${maxLeverage.toString()}x on ${symbol}.`;
  if (!entry || !value || !leverage || errors.leverage) return { ok: false, errors };

  const sizeBase = value.div(entry);
  const position: EvaluatedPosition = {
    side: draft.side,
    entryPriceUsd: entry,
    sizeBase,
    collateralUsd: collateralForLeverage(entry, sizeBase, leverage),
  };
  return {
    ok: true,
    result: {
      ...base,
      position,
      verdict: evaluatePosition(position, market.context, at),
      liquidationLabel: "MODELLED",
    },
  };
}
