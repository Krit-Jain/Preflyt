import { describe, expect, it } from "vitest";
import {
  correlation,
  fitTimeConstant,
  horizonTest,
  predictedMove,
  pullOf,
  stepsFor,
  type BookSample,
  type OracleSample,
} from "./impact-study.js";

const MIN = 60_000;
const TAU = 30 * MIN;

// A book whose $1 000 bid fill is 101: one level of $1 010 at 101.
const book = (timeMs: number): BookSample => ({
  timeMs,
  bids: [[101, 10]],
  asks: [[102, 10]],
});

// An oracle that follows the documented EMA toward 101 exactly, every minute from 100.
const series: OracleSample[] = Array.from({ length: 121 }, (_, i) => ({
  timeMs: i * MIN,
  oracleUsd: 101 - Math.exp(-(i * MIN) / TAU),
}));

describe("pullOf", () => {
  it("is the documented impact target relative to the previous price", () => {
    expect(pullOf(book(0), 100, 1000)).toBeCloseTo(0.01, 12);
  });
});

describe("stepsFor", () => {
  const books = [book(30_000), book(MIN + 30_000), book(200 * MIN)];
  const steps = stepsFor("T", series, books, 1000, 2 * MIN);

  it("pairs each book with the price before it and the next one", () => {
    expect(steps).toHaveLength(2);
    expect(steps[0]?.dtMs).toBe(MIN);
    expect(steps[0]?.movedFraction).toBeCloseTo((series[1]?.oracleUsd ?? Number.NaN) / 100 - 1, 12);
  });

  it("skips a book with no later price", () => {
    expect(steps.every((s) => s.timeMs < 200 * MIN)).toBe(true);
  });
});

describe("fitTimeConstant", () => {
  it("recovers the time constant the prices were generated with", () => {
    const books = series.slice(0, -1).map((s) => book(s.timeMs + 1_000));
    const steps = stepsFor("T", series, books, 1000, 2 * MIN);
    const grid = [10, 20, 30, 45, 60, 90].map((m) => m * MIN);
    const fit = fitTimeConstant(steps, grid);
    expect(fit.timeConstantMs).toBe(TAU);
    expect(fit.rmseFraction).toBeLessThan(1e-9);
  });
});

describe("correlation", () => {
  it("is 1 for a perfect line, −1 for its mirror", () => {
    expect(correlation([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 12);
    expect(correlation([1, 2, 3], [6, 4, 2])).toBeCloseTo(-1, 12);
    expect(correlation([1], [1])).toBeNaN();
  });
});

describe("horizonTest", () => {
  it("beats holding the price when the book's pull persists", () => {
    const r = horizonTest(
      [{ series, books: [book(0), book(10 * MIN)] }],
      TAU,
      30 * MIN,
      MIN,
      1000,
      0.001,
    );
    expect(r.n).toBe(2);
    expect(r.modelMaeFraction).toBeLessThan(1e-9);
    expect(r.holdMaeFraction).toBeGreaterThan(0.004);
    expect(r.directionHits).toBe(2);
    // From 100 the model expects 100 + 1 × (1 − e^−1) after one time constant.
    expect(predictedMove(0.01, TAU, TAU)).toBeCloseTo(0.01 * (1 - Math.exp(-1)), 12);
  });
});
