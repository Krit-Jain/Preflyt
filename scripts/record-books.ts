/**
 * Records every stock and ETF perp's order book with Phoenix's oracle price, for
 * the impact-pricing study (pnpm study:impact).
 *
 *   pnpm record:books --until 2026-12-07T01:45:00Z
 *
 * Writes <out>/stats.jsonl (all markets' oracle and mark, once per round) and
 * <out>/<SYMBOL>.jsonl (one book per line). Each side keeps enough levels to
 * fill well beyond Phoenix's $1 000 impact notional. Read-only public GETs,
 * paced to stay under the API's rate limit.
 */
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ApiError, createPhoenixHttpClient, type Orderbook } from "@preflyt/adapters";

const { values } = parseArgs({
  options: {
    out: { type: "string" },
    until: { type: "string" },
    "pause-ms": { type: "string", default: "1400" },
  },
});

const KEEP_USD = 20_000;
const KEEP_LEVELS = 300;

const until = new Date(values.until ?? "");
if (Number.isNaN(until.getTime())) throw new Error("--until must be an ISO timestamp");
const pauseMs = Number(values["pause-ms"]);
const outDir =
  values.out ?? join("recordings-local", `books-${new Date().toISOString().slice(0, 10)}`);
const client = createPhoenixHttpClient({ retries: 4, backoffMs: 5000 });
const pause = () => new Promise((resolve) => setTimeout(resolve, pauseMs));

function keep(levels: Orderbook["bids"]): Orderbook["bids"] {
  const out: Orderbook["bids"] = [];
  let usd = 0;
  for (const level of levels) {
    out.push(level);
    usd += level[0] * level[1];
    if (usd >= KEEP_USD || out.length >= KEEP_LEVELS) break;
  }
  return out;
}

function describe(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

await mkdir(outDir, { recursive: true });
const symbols = (await client.listMarkets())
  .filter((m) => m.metadata?.assetClass === "equities")
  .map((m) => m.symbol)
  .sort();
console.log(`Recording ${symbols.length} books to ${outDir} until ${until.toISOString()}`);

while (Date.now() < until.getTime()) {
  try {
    const stats = await client.listLatestMarketStats();
    const markets = stats
      .filter((s) => symbols.includes(s.symbol))
      .map((s) => ({ s: s.symbol, t: s.timestamp_ms, mark: s.mark_price, oracle: s.oracle_price }));
    const line = { recordedAt: new Date().toISOString(), markets };
    await appendFile(join(outDir, "stats.jsonl"), `${JSON.stringify(line)}\n`);
  } catch (error) {
    console.error(new Date().toISOString(), "stats", describe(error));
  }
  for (const symbol of symbols) {
    if (Date.now() >= until.getTime()) break;
    try {
      const book = await client.getOrderbook(symbol);
      const line = {
        recordedAt: new Date().toISOString(),
        slot: book.slot,
        bids: keep(book.bids),
        asks: keep(book.asks),
      };
      await appendFile(join(outDir, `${symbol}.jsonl`), `${JSON.stringify(line)}\n`);
    } catch (error) {
      console.error(new Date().toISOString(), symbol, describe(error));
    }
    await pause();
  }
}
console.log("Done", new Date().toISOString());
