import type { Dec } from "@preflyt/engine";
import {
  adverseDistanceAtLeverage,
  countCrossings,
  observationFromRecord,
  type ClosureObservation,
  type ClosureRecord,
  type CrossingCount,
  type LeverageRisk,
  type Side,
} from "@preflyt/engine";

/** One dataset file (fixtures/history/phoenix-closures/{SYMBOL}.json), the parts the app reads. */
export interface ClosureDataset {
  readonly symbol: string;
  readonly source: { readonly retrievedAt: string };
  readonly closures: readonly ClosureRecord[];
}

export type Channel = "during" | "reopen" | null;

export interface HistoryRow {
  readonly startUtc: Date;
  readonly reopenUtc: Date;
  /** Largest move against the position while closed, from the band centre (≥ 0 means adverse). */
  readonly closureAdverse: Dec;
  /** The total move at reopen against the position (negative when it moved in its favour). */
  readonly reopenAdverse: Dec;
  readonly crossed: Channel;
}

export interface HistoryView {
  readonly retrievedAt: string;
  /** The liquidation distance the counts were made for. */
  readonly adverseDistance: Dec;
  readonly count: CrossingCount;
  readonly rows: readonly HistoryRow[];
}

export function observationsOf(dataset: ClosureDataset): ClosureObservation[] {
  return dataset.closures.map(observationFromRecord);
}

/**
 * Applies the position's adverse distance from the band centre to every past
 * closure: "if your liquidation price had been this far away then".
 */
export function historyFor(dataset: ClosureDataset, side: Side, adverseDistance: Dec): HistoryView {
  const observations = observationsOf(dataset);
  const rows = observations.map((o): HistoryRow => {
    const closureAdverse = side === "long" ? o.maxDownFraction : o.maxUpFraction;
    const reopenAdverse = side === "long" ? o.gapFraction.neg() : o.gapFraction;
    const crossed: Channel = closureAdverse.gte(adverseDistance)
      ? "during"
      : reopenAdverse.gte(adverseDistance)
        ? "reopen"
        : null;
    return { startUtc: o.startUtc, reopenUtc: o.reopenUtc, closureAdverse, reopenAdverse, crossed };
  });
  return {
    retrievedAt: dataset.source.retrievedAt,
    adverseDistance,
    count: countCrossings(side, adverseDistance, observations),
    rows,
  };
}

export interface LeverageRow {
  readonly leverage: number;
  readonly duringClosure: number;
  readonly atReopenOnly: number;
  readonly sampleSize: number;
}

/** Common leverage choices up to the market's maximum, with past crossings for a fresh position. */
export function leverageTable(
  dataset: ClosureDataset,
  side: Side,
  risk: LeverageRisk,
  maxLeverage: Dec,
): LeverageRow[] {
  const observations = observationsOf(dataset);
  const choices = [2, 3, 5, 8, 10, 12, 15, 20].filter((l) => maxLeverage.gte(l));
  return choices.map((leverage) => {
    const c = countCrossings(side, adverseDistanceAtLeverage(side, leverage, risk), observations);
    return {
      leverage,
      duringClosure: c.duringClosure,
      atReopenOnly: c.atReopenOnly,
      sampleSize: c.sampleSize,
    };
  });
}
