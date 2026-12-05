/**
 * Records Phoenix market session state across a closed period and its reopen.
 *
 *   pnpm record:phoenix                       # every equity and ETF perp, stops 90 min after reopen
 *   pnpm record:phoenix --symbols NVDA,TSLA --until 2026-12-07T02:30:00Z
 *
 * Writes one JSON line per market per poll to <out>/<SYMBOL>.jsonl. Polls every
 * --interval seconds, and every --burst-interval seconds within --burst-window
 * minutes of a session transition, so the reopen snap is captured closely.
 * Read-only: it calls public GET endpoints and holds no keys.
 */
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ApiError, createPhoenixHttpClient } from "@preflyt/adapters";
import { nextDelayMs, toSnapshotRow } from "./lib/market-snapshot.js";

/** Records every market whose Phoenix asset class is "equities" (stocks and ETFs). */
const ALL_EQUITIES = "equities";
const MINUTE_MS = 60_000;

const { values } = parseArgs({
  options: {
    symbols: { type: "string", default: ALL_EQUITIES },
    out: { type: "string" },
    interval: { type: "string", default: "300" },
    "burst-interval": { type: "string", default: "15" },
    "burst-window": { type: "string", default: "20" },
    until: { type: "string" },
  },
});

function positiveNumber(name: string, raw: string | undefined): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`--${name} must be a positive number`);
  return value;
}

const symbolArg = values.symbols ?? ALL_EQUITIES;
const fixedSymbols =
  symbolArg === ALL_EQUITIES ? null : symbolArg.split(",").map((s) => s.trim().toUpperCase());
const timing = {
  baseIntervalMs: positiveNumber("interval", values.interval) * 1000,
  burstIntervalMs: positiveNumber("burst-interval", values["burst-interval"]) * 1000,
  burstWindowMs: positiveNumber("burst-window", values["burst-window"]) * MINUTE_MS,
};
const startedAt = new Date();
const outDir =
  values.out ?? join("recordings-local", `phoenix-${startedAt.toISOString().slice(0, 10)}`);
const client = createPhoenixHttpClient({ retries: 3, backoffMs: 1000 });

let stopping = false;
process.on("SIGINT", () => {
  console.log("\nStopping after the current poll...");
  stopping = true;
});

function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

async function logFailure(now: Date, symbol: string, reason: string): Promise<void> {
  const line = { recordedAt: now.toISOString(), symbol, error: reason };
  await appendFile(join(outDir, "errors.jsonl"), `${JSON.stringify(line)}\n`);
}

/** Two bulk requests per poll, whatever the number of markets, to stay inside rate limits. */
async function pollOnce(now: Date): Promise<Date[]> {
  const [markets, stats] = await Promise.all([
    client.listMarkets(),
    client.listLatestMarketStats(),
  ]);
  const marketBySymbol = new Map(markets.map((m) => [m.symbol, m]));
  const statsBySymbol = new Map(stats.map((s) => [s.symbol, s]));

  // The equity list is re-read every poll, so a market listed mid-weekend is picked up.
  const symbols =
    fixedSymbols ??
    markets.filter((m) => m.metadata?.assetClass === ALL_EQUITIES).map((m) => m.symbol);

  const transitions: Date[] = [];
  let recorded = 0;
  let summary = "";
  for (const symbol of symbols) {
    const market = marketBySymbol.get(symbol);
    const marketStats = statsBySymbol.get(symbol);
    if (!market || !marketStats) {
      await logFailure(now, symbol, "market or stats missing from bulk response");
      continue;
    }
    const row = toSnapshotRow(market, marketStats, now);
    if (row.nextTransitionUtc) transitions.push(new Date(row.nextTransitionUtc));
    await appendFile(join(outDir, `${symbol}.jsonl`), `${JSON.stringify(row)}\n`);
    recorded += 1;
    summary ||= `  ${row.symbol} ${row.status} mark ${row.markPriceUsd} oracle ${row.oraclePriceUsd}`;
  }
  console.log(`${now.toISOString()}  ok ${recorded}/${symbols.length}${summary}`);
  return transitions;
}

async function resolveStopTime(): Promise<Date> {
  if (values.until) {
    const until = new Date(values.until);
    if (Number.isNaN(until.getTime())) throw new Error("--until must be an ISO timestamp");
    return until;
  }
  const next = await client.getNextTransition(fixedSymbols?.[0] ?? "NVDA");
  return new Date(new Date(next.utcNextTransition).getTime() + 90 * MINUTE_MS);
}

async function main(): Promise<void> {
  await mkdir(outDir, { recursive: true });
  const stopAt = await resolveStopTime();
  await writeFile(
    join(outDir, "meta.json"),
    `${JSON.stringify({ startedAt: startedAt.toISOString(), stopAt: stopAt.toISOString(), symbols: fixedSymbols ?? ALL_EQUITIES, ...timing, source: "https://perp-api.phoenix.trade" }, null, 2)}\n`,
  );
  console.log(
    `Recording ${fixedSymbols?.join(", ") ?? "all equity and ETF perps"} to ${outDir} until ${stopAt.toISOString()}`,
  );

  let transitions: Date[] = [];
  while (!stopping && Date.now() < stopAt.getTime()) {
    const now = new Date();
    try {
      transitions = await pollOnce(now);
    } catch (error) {
      // A failed poll is logged and retried at the next interval; the run continues.
      await logFailure(now, "*", describeError(error));
      console.error(`${now.toISOString()}  poll failed: ${describeError(error)}`);
    }
    const delay = nextDelayMs(new Date(), transitions, timing);
    const wakeAt = Date.now() + delay;
    while (!stopping && Date.now() < wakeAt) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(1000, wakeAt - Date.now())));
    }
  }
  console.log("Recording finished.");
}

main().catch((error: unknown) => {
  console.error(describeError(error));
  process.exitCode = 1;
});
