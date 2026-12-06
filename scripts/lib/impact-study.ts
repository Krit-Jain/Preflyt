import { impactTarget, type BookLevel } from "@preflyt/engine";

/**
 * Statistics over recorded closed-market data. These are measurements about
 * the venue's pricing, not money: plain numbers are enough here, and every
 * book target still goes through the engine's decimal impact calculation.
 */

export interface OracleSample {
  readonly timeMs: number;
  readonly oracleUsd: number;
}

export interface BookSample {
  readonly timeMs: number;
  readonly bids: readonly BookLevel[];
  readonly asks: readonly BookLevel[];
}

/** One observed oracle move after a recorded book. */
export interface Step {
  readonly symbol: string;
  readonly timeMs: number;
  readonly dtMs: number;
  /** Where the book pulled the price, as a fraction of the price before the move. */
  readonly pullFraction: number;
  /** How far the price actually moved over dtMs. */
  readonly movedFraction: number;
}

function lastAtOrBefore(series: readonly OracleSample[], timeMs: number): number {
  let found = -1;
  for (let i = 0; i < series.length; i += 1) {
    if ((series[i] as OracleSample).timeMs <= timeMs) found = i;
    else break;
  }
  return found;
}

/** Phoenix's book pull for one book against the price before it. */
export function pullOf(book: BookSample, oracleUsd: number, notionalUsd: number): number {
  const t = impactTarget(book, oracleUsd, notionalUsd);
  return t.targetUsd.div(oracleUsd).minus(1).toNumber();
}

/** Pairs every book with the oracle sample before it and the next one; series sorted by time. */
export function stepsFor(
  symbol: string,
  series: readonly OracleSample[],
  books: readonly BookSample[],
  notionalUsd: number,
  maxDtMs: number,
): Step[] {
  const out: Step[] = [];
  for (const book of books) {
    const i = lastAtOrBefore(series, book.timeMs);
    const before = series[i];
    const after = series[i + 1];
    if (!before || !after) continue;
    const dtMs = after.timeMs - before.timeMs;
    if (dtMs <= 0 || dtMs > maxDtMs) continue;
    out.push({
      symbol,
      timeMs: book.timeMs,
      dtMs,
      pullFraction: pullOf(book, before.oracleUsd, notionalUsd),
      movedFraction: after.oracleUsd / before.oracleUsd - 1,
    });
  }
  return out;
}

/** The documented continuous EMA: the share of the pull covered in dtMs. */
export function predictedMove(pullFraction: number, dtMs: number, timeConstantMs: number): number {
  return pullFraction * (1 - Math.exp(-dtMs / timeConstantMs));
}

/** The time constant on the grid with the least squared error between predicted and actual moves. */
export function fitTimeConstant(
  steps: readonly Step[],
  gridMs: readonly number[],
): { timeConstantMs: number; rmseFraction: number } {
  let best = { timeConstantMs: Number.NaN, rmseFraction: Number.POSITIVE_INFINITY };
  for (const tau of gridMs) {
    let sse = 0;
    for (const s of steps)
      sse += (predictedMove(s.pullFraction, s.dtMs, tau) - s.movedFraction) ** 2;
    const rmse = Math.sqrt(sse / Math.max(steps.length, 1));
    if (rmse < best.rmseFraction) best = { timeConstantMs: tau, rmseFraction: rmse };
  }
  return best;
}

export function correlation(xs: readonly number[], ys: readonly number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return Number.NaN;
  const mean = (v: readonly number[]) => v.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const mx = mean(xs);
  const my = mean(ys);
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = (xs[i] as number) - mx;
    const dy = (ys[i] as number) - my;
    cov += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  }
  return cov / Math.sqrt(vx * vy);
}

export interface HorizonResult {
  readonly horizonMs: number;
  readonly n: number;
  /** Mean absolute error of the model's forecast, as a fraction of the price. */
  readonly modelMaeFraction: number;
  /** Mean absolute error of assuming the price stays where it is. */
  readonly holdMaeFraction: number;
  /** Forecasts that called the direction of a move of at least `minMoveFraction`. */
  readonly directionHits: number;
  readonly directionN: number;
}

/**
 * Out-of-sample test: from each book, forecast the price `horizonMs` later by
 * holding the book's pull fixed, and compare with the price actually recorded
 * nearest that time (within toleranceMs).
 */
export function horizonTest(
  data: readonly { series: readonly OracleSample[]; books: readonly BookSample[] }[],
  timeConstantMs: number,
  horizonMs: number,
  toleranceMs: number,
  notionalUsd: number,
  minMoveFraction: number,
): HorizonResult {
  let n = 0;
  let model = 0;
  let hold = 0;
  let hits = 0;
  let directionN = 0;
  for (const { series, books } of data) {
    for (const book of books) {
      const before = series[lastAtOrBefore(series, book.timeMs)];
      if (!before) continue;
      const want = before.timeMs + horizonMs;
      let later: OracleSample | undefined;
      for (const s of series) {
        if (
          Math.abs(s.timeMs - want) <= toleranceMs &&
          (!later || Math.abs(s.timeMs - want) < Math.abs(later.timeMs - want))
        )
          later = s;
      }
      if (!later) continue;
      const pull = pullOf(book, before.oracleUsd, notionalUsd);
      const forecast = predictedMove(pull, later.timeMs - before.timeMs, timeConstantMs);
      const actual = later.oracleUsd / before.oracleUsd - 1;
      n += 1;
      model += Math.abs(forecast - actual);
      hold += Math.abs(actual);
      if (Math.abs(actual) >= minMoveFraction) {
        directionN += 1;
        if (Math.sign(forecast) === Math.sign(actual)) hits += 1;
      }
    }
  }
  return {
    horizonMs,
    n,
    modelMaeFraction: n ? model / n : Number.NaN,
    holdMaeFraction: n ? hold / n : Number.NaN,
    directionHits: hits,
    directionN,
  };
}
