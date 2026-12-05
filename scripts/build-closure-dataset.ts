/**
 * Builds the Phoenix closure dataset: one file per equity or ETF perp with
 * every past closed period measured from Phoenix's own public price history.
 *
 *   pnpm build:closures                         # every equity and ETF perp
 *   pnpm build:closures --symbols NVDA,TSLA
 *
 * Anyone can re-run it against the public API to reproduce the files.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  ApiError,
  PHOENIX_API_BASE_URL,
  createPhoenixHttpClient,
  toSessionCalendar,
  type Candle,
  type MarketStatsPoint,
  type MarketView,
} from "@preflyt/adapters";
import { Dec, type SessionCalendar } from "@preflyt/engine";
import { buildClosureRecords } from "./lib/closure-dataset.js";

const HOUR_MS = 3_600_000;
// Before Phoenix's first equity listing (June 2026); the API returns data from listing onward.
const HISTORY_START = new Date("2026-01-01T00:00:00Z");
const STATS_PAGE = 10_000;
// Stay under the API's 2 500-candle range limit.
const CANDLE_PAGE = 2_400;
const OPTIONS = { settleMs: 5 * 60_000, maxGapMs: 30 * 60_000 };
const PAUSE_MS = 300;

const { values } = parseArgs({
  options: {
    symbols: { type: "string", default: "equities" },
    out: { type: "string", default: join("fixtures", "history", "phoenix-closures") },
  },
});

const client = createPhoenixHttpClient({ retries: 4, backoffMs: 2000 });
const pause = () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));

async function allStats(symbol: string, end: Date): Promise<MarketStatsPoint[]> {
  const out: MarketStatsPoint[] = [];
  let start = HISTORY_START;
  for (;;) {
    const page = await client.getMarketStatsHistory({
      symbol,
      timeframe: "5m",
      start,
      end,
      limit: STATS_PAGE,
    });
    await pause();
    out.push(...page);
    const last = page.at(-1);
    if (!last || page.length < STATS_PAGE) return out;
    start = new Date(Date.parse(last.timestamp) + 1000);
  }
}

/** The API rejects any range longer than 2 500 candles, so page by time window. */
async function allHourlyCandles(symbol: string, from: Date, end: Date): Promise<Candle[]> {
  const out: Candle[] = [];
  for (let startMs = from.getTime(); startMs < end.getTime(); startMs += CANDLE_PAGE * HOUR_MS) {
    const page = await client.getCandles({
      symbol,
      timeframe: "1h",
      startTimeMs: startMs,
      endTimeMs: Math.min(startMs + CANDLE_PAGE * HOUR_MS, end.getTime()),
    });
    await pause();
    out.push(...page);
  }
  return out;
}

async function buildOne(market: MarketView, calendar: SessionCalendar, now: Date): Promise<string> {
  const stats = await allStats(market.symbol, now);
  const firstStat = stats[0];
  const candles = firstStat
    ? await allHourlyCandles(market.symbol, new Date(firstStat.timestamp), now)
    : [];
  const records = buildClosureRecords(calendar, stats, candles, OPTIONS);
  const tier = market.leverageTiers[0];

  const file = {
    label: "HISTORICAL",
    symbol: market.symbol,
    description:
      "Past Phoenix closed periods for this market, measured from Phoenix's own index (spot) and mark price history.",
    source: {
      api: PHOENIX_API_BASE_URL,
      indexSeries: `GET /v1/market/${market.symbol}/stats?timeframe=5m`,
      markBars: `GET /v1/candles/${market.symbol}?timeframe=1h`,
      calendar: `GET /v1/market/${market.symbol}/market-calendar (${calendar.id})`,
      retrievedAt: now.toISOString(),
    },
    method: {
      referenceUsd: "last index sample at or before the period start (the last external price)",
      lastInternalUsd: "last index sample before reopen (Phoenix's internal, impact-priced value)",
      reopenUsd: `first index sample at or after reopen + ${OPTIONS.settleMs / 60_000} min`,
      markRange: "lowest and highest mark across hourly candles that lie fully inside the period",
      maxSampleGapMinutes: OPTIONS.maxGapMs / 60_000,
    },
    marketAtRetrieval: {
      tierMaxLeverage: tier ? String(tier.maxLeverage) : null,
      maintenanceFraction: new Dec(market.riskFactors.maintenanceBps).div(10_000).toString(),
    },
    coverage: { firstPointUtc: records.firstPointUtc, lastPointUtc: records.lastPointUtc },
    closures: records.closures,
    excluded: records.excluded,
  };
  await writeFile(
    join(values.out ?? "", `${market.symbol}.json`),
    `${JSON.stringify(file, null, 2)}\n`,
  );
  return `${market.symbol}: ${records.closures.length} closures, ${records.excluded.length} excluded`;
}

async function main(): Promise<void> {
  const now = new Date();
  await mkdir(values.out ?? "", { recursive: true });
  const markets = await client.listMarkets();
  const wanted =
    values.symbols === "equities"
      ? markets.filter((m) => m.metadata?.assetClass === "equities")
      : markets.filter((m) => (values.symbols ?? "").split(",").includes(m.symbol));

  const calendars = new Map<string, SessionCalendar>();
  for (const market of wanted) {
    try {
      const calendarId = market.metadata?.calendar?.id ?? market.symbol;
      let calendar = calendars.get(calendarId);
      if (!calendar) {
        calendar = toSessionCalendar(await client.getMarketCalendar(market.symbol));
        calendars.set(calendarId, calendar);
      }
      console.log(await buildOne(market, calendar, now));
    } catch (error) {
      const reason =
        error instanceof ApiError || error instanceof Error ? error.message : "unknown";
      console.error(`${market.symbol}: failed: ${reason}`);
      process.exitCode = 1;
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
