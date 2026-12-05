import {
  Dec,
  adverseDistanceAtLeverage,
  countCrossings,
  type ClosureObservation,
  type LeverageRisk,
  type Side,
} from "@preflyt/engine";
import type { ClosureRecord } from "./closure-dataset.js";

/** One market's dataset file, as written by build-closure-dataset. */
export interface MarketHistory {
  readonly symbol: string;
  readonly risk: LeverageRisk & { readonly tierMaxLeverage: string };
  readonly closures: readonly ClosureObservation[];
}

/** Rebuilds the derived fractions from a stored record, exactly as observeClosure defines them. */
export function toObservation(record: ClosureRecord): ClosureObservation {
  const one = new Dec(1);
  const referenceUsd = new Dec(record.referenceUsd);
  const lastInternalUsd = new Dec(record.lastInternalUsd);
  const reopenUsd = new Dec(record.reopenUsd);
  const markHighUsd = new Dec(record.markHighUsd);
  const markLowUsd = new Dec(record.markLowUsd);
  return {
    startUtc: new Date(record.startUtc),
    reopenUtc: new Date(record.reopenUtc),
    referenceUsd,
    lastInternalUsd,
    reopenUsd,
    markHighUsd,
    markLowUsd,
    driftFraction: lastInternalUsd.div(referenceUsd).minus(one),
    snapFraction: reopenUsd.div(lastInternalUsd).minus(one),
    gapFraction: reopenUsd.div(referenceUsd).minus(one),
    maxUpFraction: markHighUsd.div(referenceUsd).minus(one),
    maxDownFraction: one.minus(markLowUsd.div(referenceUsd)),
  };
}

/** Nearest-rank quantile: the smallest value with at least p of the sample at or below it. */
export function quantile(values: readonly Dec[], p: number): Dec | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a.comparedTo(b));
  const rank = Math.max(1, Math.ceil(p * sorted.length));
  return sorted[rank - 1] ?? null;
}

const bandOf = (m: MarketHistory) => new Dec(1).div(m.risk.tierMaxLeverage);

/** Closures whose total reopen move went further than the band that capped the mark. */
export function gapsBeyondBand(markets: readonly MarketHistory[]): number {
  return markets.reduce(
    (n, m) => n + m.closures.filter((o) => o.gapFraction.abs().gt(bandOf(m))).length,
    0,
  );
}

export interface Anticipation {
  readonly sampleSize: number;
  /** Closures where the internal price moved the same way as the reopen. */
  readonly sameDirection: number;
  /** Median of drift / gap: the share of the reopen move already priced before reopen. */
  readonly medianShare: Dec | null;
}

/** How much of each reopen move Phoenix's internal price had already made, for moves of at least minGap. */
export function anticipation(markets: readonly MarketHistory[], minGap: Dec): Anticipation {
  const big = markets.flatMap((m) => m.closures).filter((o) => o.gapFraction.abs().gte(minGap));
  return {
    sampleSize: big.length,
    sameDirection: big.filter(
      (o) => o.driftFraction.isNeg() === o.gapFraction.isNeg() && !o.driftFraction.isZero(),
    ).length,
    medianShare: quantile(
      big.map((o) => o.driftFraction.div(o.gapFraction)),
      0.5,
    ),
  };
}

export interface ChannelRow {
  readonly leverage: number;
  readonly side: Side;
  /** Markets that allow this leverage. */
  readonly markets: number;
  readonly sampleSize: number;
  readonly duringClosure: number;
  readonly atReopenOnly: number;
}

/** Pooled crossings by channel for a position entered at the reference price, per market's own risk. */
export function channelTable(
  markets: readonly MarketHistory[],
  leverages: readonly number[],
): ChannelRow[] {
  const sides: Side[] = ["long", "short"];
  return leverages.flatMap((leverage) =>
    sides.map((side) => {
      const eligible = markets.filter(
        (m) => m.closures.length > 0 && new Dec(m.risk.tierMaxLeverage).gte(leverage),
      );
      const counts = eligible.map((m) =>
        countCrossings(side, adverseDistanceAtLeverage(side, leverage, m.risk), m.closures),
      );
      return {
        leverage,
        side,
        markets: eligible.length,
        sampleSize: counts.reduce((n, c) => n + c.sampleSize, 0),
        duringClosure: counts.reduce((n, c) => n + c.duringClosure, 0),
        atReopenOnly: counts.reduce((n, c) => n + c.atReopenOnly, 0),
      };
    }),
  );
}
