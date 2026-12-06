import { Dec, emaToward, impactTarget, timeToReach, type Book, type Side } from "@preflyt/engine";

/** Phoenix's impact-pricing parameters: documented notional, and the time constant in use. */
export interface ImpactModel {
  readonly notionalUsd: number;
  readonly timeConstantMs: number;
}

export interface Projection {
  readonly afterMs: number;
  readonly priceUsd: Dec;
}

export interface PricePull {
  readonly oracleUsd: Dec;
  /** Where the book is pulling the price, before the bounds. */
  readonly targetUsd: Dec;
  /** The pull as Phoenix can express it: the target held to the closed-market bounds. */
  readonly boundedTargetUsd: Dec;
  readonly pullFraction: Dec;
  readonly projections: readonly Projection[];
  /** USD held at the best bid and best ask: what one $1 000 fill mostly takes. */
  readonly bestBidUsd: Dec | null;
  readonly bestAskUsd: Dec | null;
  /** A side too thin to fill the notional adds nothing to the pull. */
  readonly thinSide: "bids" | "asks" | "both" | null;
}

const clamp = (v: Dec, min: Dec, max: Dec) => Dec.min(Dec.max(v, min), max);

function levelUsd(level: Book["bids"][number] | undefined): Dec | null {
  return level ? new Dec(level[0]).times(level[1]) : null;
}

/** Phoenix's documented impact pricing applied to the current book, projected while it holds. */
export function pricePull(
  book: Book,
  oracleUsd: Dec,
  band: { readonly minUsd: Dec; readonly maxUsd: Dec },
  model: ImpactModel,
  horizonsMs: readonly number[],
): PricePull {
  const t = impactTarget(book, oracleUsd, model.notionalUsd);
  const bounded = clamp(t.targetUsd, band.minUsd, band.maxUsd);
  const thin =
    t.bidFillUsd === null && t.askFillUsd === null
      ? "both"
      : t.bidFillUsd === null
        ? "bids"
        : t.askFillUsd === null
          ? "asks"
          : null;
  return {
    oracleUsd,
    targetUsd: t.targetUsd,
    boundedTargetUsd: bounded,
    pullFraction: t.targetUsd.div(oracleUsd).minus(1),
    projections: horizonsMs.map((afterMs) => ({
      afterMs,
      priceUsd: clamp(
        emaToward(oracleUsd, t.targetUsd, afterMs, model.timeConstantMs),
        band.minUsd,
        band.maxUsd,
      ),
    })),
    bestBidUsd: levelUsd(book.bids[0]),
    bestAskUsd: levelUsd(book.asks[0]),
    thinSide: thin,
  };
}

export type Reach =
  | { readonly kind: "outside-bounds" }
  | { readonly kind: "pulled-away" }
  | { readonly kind: "falls-short" }
  | { readonly kind: "reaches"; readonly afterMs: Dec };

/**
 * Whether the current pull alone would carry Phoenix's price to a liquidation
 * price, and how soon. Against a long the price must fall to it; against a short, rise.
 */
export function reachOf(
  pull: PricePull,
  side: Side,
  liquidationUsd: Dec,
  band: { readonly minUsd: Dec; readonly maxUsd: Dec },
  model: ImpactModel,
): Reach {
  if (liquidationUsd.lt(band.minUsd) || liquidationUsd.gt(band.maxUsd))
    return { kind: "outside-bounds" };
  const against =
    side === "long" ? pull.targetUsd.lt(pull.oracleUsd) : pull.targetUsd.gt(pull.oracleUsd);
  if (!against) return { kind: "pulled-away" };
  const afterMs = timeToReach(
    pull.oracleUsd,
    pull.boundedTargetUsd,
    liquidationUsd,
    model.timeConstantMs,
  );
  return afterMs === null ? { kind: "falls-short" } : { kind: "reaches", afterMs };
}
