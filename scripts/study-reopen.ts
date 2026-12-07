/**
 * Measures a recorded closure and its reopen, from a recording made by
 * pnpm record:phoenix, and writes fixtures/research/reopen-study.json and
 * docs/research/phoenix-weekend-reopen.md. Every number in both comes from here.
 *
 *   pnpm study:reopen --recording recordings-local/phoenix-weekend-2026-12-05
 */
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { MarketSnapshotRow } from "./lib/market-snapshot.js";
import { renderReopenStudy, type ReopenStudy } from "./lib/reopen-report.js";
import {
  openSession,
  studyMarket,
  summarizeReopen,
  type MarketReopen,
} from "./lib/reopen-study.js";
import { writeFormatted } from "./lib/write-formatted.js";

const { values } = parseArgs({ options: { recording: { type: "string" } } });
if (!values.recording) throw new Error("--recording is required");
const dir = values.recording;

const meta = JSON.parse(await readFile(join(dir, "meta.json"), "utf8")) as {
  source: string;
  baseIntervalMs: number;
  burstIntervalMs: number;
  burstWindowMs: number;
};

const nullableString = (v: unknown) => v === null || typeof v === "string";
const nullableBoolean = (v: unknown) => v === null || typeof v === "boolean";

/** The recording is our own output, but a truncated or edited line must not pass silently. */
function asRow(value: unknown, where: string): MarketSnapshotRow {
  const r = value as Record<string, unknown>;
  const ok =
    typeof r === "object" &&
    r !== null &&
    typeof r.recordedAt === "string" &&
    !Number.isNaN(Date.parse(r.recordedAt)) &&
    typeof r.symbol === "string" &&
    nullableString(r.status) &&
    nullableBoolean(r.isAfterHours) &&
    nullableBoolean(r.isReopen) &&
    [
      "lastKnownIndexPriceUsd",
      "afterHoursRadiusUsd",
      "markBandMinUsd",
      "markBandMaxUsd",
      "executionBandMinUsd",
      "executionBandMaxUsd",
      "nextTransitionUtc",
    ].every((k) => nullableString(r[k])) &&
    typeof r.markPriceUsd === "number" &&
    Number.isFinite(r.markPriceUsd) &&
    r.markPriceUsd > 0 &&
    typeof r.oraclePriceUsd === "number";
  if (!ok) throw new Error(`unexpected row in ${where}`);
  return r as unknown as MarketSnapshotRow;
}

const allRows: MarketSnapshotRow[] = [];
const markets: MarketReopen[] = [];
const files = (await readdir(dir)).filter((f) => f.endsWith(".jsonl") && f !== "errors.jsonl");
for (const file of files.sort()) {
  const rows = (await readFile(join(dir, file), "utf8"))
    .trim()
    .split("\n")
    .map((line, i) => asRow(JSON.parse(line), `${file}:${i + 1}`))
    .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
  allRows.push(...rows);
  const market = studyMarket(rows);
  if (market) markets.push(market);
}
if (allRows.length === 0) throw new Error(`no rows in ${dir}`);

const times = allRows.map((r) => r.recordedAt).sort();
const study: ReopenStudy = {
  label: "RECORDED",
  recording: {
    firstUtc: times[0] as string,
    lastUtc: times.at(-1) as string,
    source: meta.source,
    baseIntervalMs: meta.baseIntervalMs,
    burstIntervalMs: meta.burstIntervalMs,
    burstWindowMs: meta.burstWindowMs,
  },
  summary: summarizeReopen(markets),
  openSession: openSession(allRows),
  markets,
};

await writeFormatted(
  join("fixtures", "research", "reopen-study.json"),
  JSON.stringify(study, null, 2),
);
await writeFormatted(
  join("docs", "research", "phoenix-weekend-reopen.md"),
  renderReopenStudy(study),
);
console.log(JSON.stringify(study.summary, null, 2));
