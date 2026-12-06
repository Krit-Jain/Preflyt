import { Dec } from "@preflyt/engine";
import type { BoundSource } from "@preflyt/adapters";
import type { MarketSnapshot } from "../data/source.js";
import type { ClosureDataset } from "./history.js";
import { marketSummary } from "./market.js";

export interface BoardRow {
  readonly symbol: string;
  readonly name: string;
  readonly referenceUsd: Dec;
  readonly markUsd: Dec;
  /** Mark against the last real-market price: Phoenix's own price for the stock while closed. */
  readonly moveFraction: Dec;
  readonly boundFraction: Dec;
  readonly boundSource: BoundSource;
  /** Phoenix's documented rule: 1 / max leverage of the first tier. */
  readonly documentedFraction: Dec;
  /** The live bound differs from the documented rule by more than rounding. */
  readonly boundDiffers: boolean;
  /** How much of the bound the move uses, from 0 (centre) to 1 (at the bound). */
  readonly boundUse: Dec;
}

/** Bounds within a tenth of a percentage point of the rule count as rounding to the tick. */
const ROUNDING = new Dec("0.001");

export function boardRows(snapshot: MarketSnapshot, at: Date): BoardRow[] {
  return snapshot.markets.flatMap((m): BoardRow[] => {
    const s = marketSummary(snapshot, m.symbol, at);
    if (!s) return [];
    const documented = new Dec(1).div(s.maxLeverage);
    const move = s.markUsd.div(s.referenceUsd).minus(1);
    return [
      {
        symbol: s.symbol,
        name: s.name,
        referenceUsd: s.referenceUsd,
        markUsd: s.markUsd,
        moveFraction: move,
        boundFraction: s.boundFraction,
        boundSource: s.boundSource,
        documentedFraction: documented,
        boundDiffers: s.boundFraction.minus(documented).abs().gt(ROUNDING),
        boundUse: s.boundFraction.isZero() ? new Dec(0) : move.abs().div(s.boundFraction),
      },
    ];
  });
}

export interface WeekendTrack {
  readonly sampleSize: number;
  /** Closures whose reopen landed closer to Phoenix's last closed-market price than to the last real price. */
  readonly closerToWeekend: number;
  /** Reopen within half a percent of Phoenix's last closed-market price. */
  readonly nearWeekend: number;
  /** Reopen within half a percent of the last real-market price. */
  readonly nearFriday: number;
}

const NEAR = new Dec("0.005");

/** How Phoenix's price at the end of each past closure compared with the reopen. */
export function weekendTrack(dataset: ClosureDataset): WeekendTrack {
  let closerToWeekend = 0;
  let nearWeekend = 0;
  let nearFriday = 0;
  for (const c of dataset.closures) {
    const reference = new Dec(c.referenceUsd);
    const reopen = new Dec(c.reopenUsd);
    const fromWeekend = reopen.minus(c.lastInternalUsd).abs();
    const fromFriday = reopen.minus(reference).abs();
    if (fromWeekend.lt(fromFriday)) closerToWeekend += 1;
    if (fromWeekend.div(reference).lte(NEAR)) nearWeekend += 1;
    if (fromFriday.div(reference).lte(NEAR)) nearFriday += 1;
  }
  return { sampleSize: dataset.closures.length, closerToWeekend, nearWeekend, nearFriday };
}
