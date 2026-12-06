/**
 * Measures how Phoenix's closed-market price follows its order book, from a
 * recording made by pnpm record:books, and writes
 * fixtures/research/impact-pricing-study.json and
 * docs/research/phoenix-impact-pricing.md. Every number in both comes from here.
 *
 *   pnpm study:impact --recording recordings-local/books-2026-12-06 --until 2026-12-07T01:00:00Z
 *
 * --until drops everything from that time on: after the reopen the price follows
 * the real market, not the book.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  correlation,
  fitTimeConstant,
  horizonTest,
  predictedMove,
  stepsFor,
  type BookSample,
  type OracleSample,
  type Step,
} from "./lib/impact-study.js";
import { renderImpactStudy, type ImpactStudy } from "./lib/impact-report.js";

const { values } = parseArgs({
  options: { recording: { type: "string" }, until: { type: "string" } },
});
if (!values.recording) throw new Error("--recording is required");
const dir = values.recording;
const untilMs = values.until ? Date.parse(values.until) : Infinity;
if (Number.isNaN(untilMs)) throw new Error("--until must be an ISO timestamp");

const MIN = 60_000;
// One oracle sample per recording round; a longer gap means the recorder stalled.
const MAX_STEP_MS = 10 * MIN;
const GRID_MS = Array.from({ length: 180 }, (_, i) => (i + 1) * MIN);
const HORIZONS_MS = [15 * MIN, 30 * MIN, 60 * MIN];
const TOLERANCE_MS = 3 * MIN;
// Moves smaller than one basis point are price-tick noise for direction counts.
const MIN_MOVE = 0.0001;

const docs = JSON.parse(
  await readFile(join("fixtures", "reference", "phoenix-impact-pricing.json"), "utf8"),
) as { source: { url: string }; notionalUsd: number; timeConstantMs: number };

const lines = async (file: string) =>
  (await readFile(join(dir, file), "utf8"))
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as unknown);

interface StatsLine {
  markets: { s: string; t: string; oracle: number }[];
}
interface BookLine {
  recordedAt: string;
  bids: [number, number][];
  asks: [number, number][];
}

const series = new Map<string, OracleSample[]>();
for (const line of (await lines("stats.jsonl")) as StatsLine[]) {
  for (const m of line.markets) {
    const list = series.get(m.s) ?? [];
    const timeMs = Number(m.t);
    if (timeMs >= untilMs) continue;
    if (list.at(-1)?.timeMs !== timeMs) list.push({ timeMs, oracleUsd: m.oracle });
    series.set(m.s, list);
  }
}

const data: { symbol: string; series: OracleSample[]; books: BookSample[] }[] = [];
for (const file of (await readdir(dir)).filter(
  (f) => f.endsWith(".jsonl") && f !== "stats.jsonl",
)) {
  const symbol = file.replace(".jsonl", "");
  const s = series.get(symbol);
  if (!s) continue;
  const books = ((await lines(file)) as BookLine[])
    .map((b) => ({ timeMs: Date.parse(b.recordedAt), bids: b.bids, asks: b.asks }))
    .filter((b) => b.timeMs < untilMs);
  data.push({ symbol, series: s, books });
}

const all: Step[] = data.flatMap((d) =>
  stepsFor(d.symbol, d.series, d.books, docs.notionalUsd, MAX_STEP_MS),
);
const times = all.map((s) => s.timeMs).sort((a, b) => a - b);
const split = times[Math.floor(times.length / 2)] ?? 0;
const train = all.filter((s) => s.timeMs < split);
const fit = fitTimeConstant(train, GRID_MS);
const fullFit = fitTimeConstant(all, GRID_MS);

// Slope of actual on predicted at the documented constant: 1 means the documented speed.
const atDocs = all.map((s) => predictedMove(s.pullFraction, s.dtMs, docs.timeConstantMs));
const slope =
  all.reduce((a, s, i) => a + (atDocs[i] ?? 0) * s.movedFraction, 0) /
  atDocs.reduce((a, p) => a + p * p, 0);

const perMarket = data
  .map((d) => {
    const steps = stepsFor(d.symbol, d.series, d.books, docs.notionalUsd, MAX_STEP_MS);
    const moving = steps.filter((s) => Math.abs(s.pullFraction) > 0.0005);
    return moving.length >= 20 ? fitTimeConstant(moving, GRID_MS).timeConstantMs : null;
  })
  .filter((t): t is number => t !== null)
  .sort((a, b) => a - b);

const tested = data.map((d) => ({
  series: d.series,
  books: d.books.filter((b) => b.timeMs >= split),
}));
const study: ImpactStudy = {
  label: "MODELLED",
  recording: {
    firstUtc: new Date(times[0] ?? 0).toISOString(),
    lastUtc: new Date(times.at(-1) ?? 0).toISOString(),
    markets: data.length,
    steps: all.length,
  },
  documented: docs,
  fit: {
    timeConstantMs: fit.timeConstantMs,
    fullSampleTimeConstantMs: fullFit.timeConstantMs,
    trainSteps: train.length,
    correlation: correlation(
      all.map((s) => predictedMove(s.pullFraction, s.dtMs, fit.timeConstantMs)),
      all.map((s) => s.movedFraction),
    ),
    slopeAtDocumented: slope,
    perMarketMedianMs: perMarket[Math.floor(perMarket.length / 2)] ?? null,
    perMarketQuartilesMs:
      perMarket.length >= 4
        ? [
            perMarket[Math.floor(perMarket.length / 4)] ?? 0,
            perMarket[Math.floor((perMarket.length * 3) / 4)] ?? 0,
          ]
        : null,
    perMarketCount: perMarket.length,
  },
  horizons: HORIZONS_MS.map((h) =>
    horizonTest(tested, fit.timeConstantMs, h, TOLERANCE_MS, docs.notionalUsd, MIN_MOVE),
  ),
};

await mkdir(join("fixtures", "research"), { recursive: true });
await writeFile(
  join("fixtures", "research", "impact-pricing-study.json"),
  `${JSON.stringify(study, null, 2)}\n`,
);
await writeFile(join("docs", "research", "phoenix-impact-pricing.md"), renderImpactStudy(study));
console.log(JSON.stringify({ fit: study.fit, horizons: study.horizons }, null, 2));
