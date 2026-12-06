/**
 * Captures one consistent offline snapshot for the web app's recorded mode: the
 * market list, latest stats, and every stock perp's order book, read one after
 * another within about a minute.
 *
 *   pnpm capture:snapshot --out fixtures/phoenix/snapshot-2026-12-06
 *
 * Responses are stored as returned, except that each book side keeps only the
 * levels needed to fill $20 000, which is twenty times Phoenix's impact notional.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { PHOENIX_API_BASE_URL, createPhoenixHttpClient, type Orderbook } from "@preflyt/adapters";

const { values } = parseArgs({ options: { out: { type: "string" } } });
if (!values.out) throw new Error("--out is required");
const out = values.out;

const KEEP_USD = 20_000;
const PAUSE_MS = 1_200;
const client = createPhoenixHttpClient({ retries: 4, backoffMs: 5000 });

async function raw(path: string): Promise<string> {
  const response = await fetch(`${PHOENIX_API_BASE_URL}${path}`);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.text();
}

function keep(levels: Orderbook["bids"]): Orderbook["bids"] {
  const kept: Orderbook["bids"] = [];
  let usd = 0;
  for (const level of levels) {
    kept.push(level);
    usd += level[0] * level[1];
    if (usd >= KEEP_USD) break;
  }
  return kept;
}

const startedAt = new Date().toISOString();
const marketsBody = await raw("/v1/view/exchange/markets");
const statsBody = await raw("/v1/markets/stats/latest");
const symbols = (await client.listMarkets())
  .filter((m) => m.metadata?.assetClass === "equities")
  .map((m) => m.symbol)
  .sort();

const books: Record<string, Orderbook> = {};
for (const symbol of symbols) {
  const book = await client.getOrderbook(symbol);
  books[symbol] = { ...book, bids: keep(book.bids), asks: keep(book.asks) };
  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
}
const finishedAt = new Date().toISOString();

await mkdir(out, { recursive: true });
await writeFile(join(out, "markets.json"), marketsBody);
await writeFile(join(out, "markets-stats-latest.json"), statsBody);
await writeFile(
  join(out, "orderbooks.json"),
  `${JSON.stringify({ label: "RECORDED", startedAt, finishedAt, keepUsdPerSide: KEEP_USD, books }, null, 1)}\n`,
);
console.log(`Captured ${symbols.length} books, ${startedAt} to ${finishedAt}`);
