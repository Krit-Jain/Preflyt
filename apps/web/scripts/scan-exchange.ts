/**
 * Exchange-wide closed-market scan: every active trader on Phoenix, read from
 * public chain state and Phoenix's public API, run through the app's own model.
 *
 *   pnpm scan:exchange
 *   pnpm scan:exchange --out fixtures/research/exchange-scan-trading-day.json
 *
 * Only totals are written. No address, wallet or single account's figures
 * leave this process. SOLANA_RPC_URL may name a private RPC; it is never printed.
 */
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { decodeGlobalTraderIndex, getTraderDecoder } from "@ellipsis-labs/rise";
import { createPhoenixHttpClient, type TraderState } from "@preflyt/adapters";
import { createServer } from "vite";
import type * as ScanModule from "../src/data/exchange-scan.js";

const RPC_URL = process.env["SOLANA_RPC_URL"] ?? "https://api.mainnet-beta.solana.com";
const PAUSE_MS = 1_200;
// getMultipleAccounts takes at most 100 keys.
const RPC_BATCH = 100;
const webRoot = fileURLToPath(new URL("..", import.meta.url));
const { values } = parseArgs({ options: { out: { type: "string" } } });
// --out is relative to where the command runs (the repo root for pnpm scripts).
const output = values.out
  ? resolve(values.out)
  : fileURLToPath(new URL("../../../fixtures/research/exchange-scan.json", import.meta.url));

interface AccountInfo {
  readonly data: readonly [string, string];
}

function isAccountInfo(value: unknown): value is AccountInfo {
  if (typeof value !== "object" || value === null || !("data" in value)) return false;
  const { data } = value;
  return Array.isArray(data) && typeof data[0] === "string" && data[1] === "base64";
}

async function accounts(keys: readonly string[]): Promise<(Uint8Array | null)[]> {
  const result: (Uint8Array | null)[] = [];
  for (let i = 0; i < keys.length; i += RPC_BATCH) {
    const response = await fetch(RPC_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getMultipleAccounts",
        params: [keys.slice(i, i + RPC_BATCH), { encoding: "base64" }],
      }),
    });
    if (!response.ok) throw new Error(`RPC answered HTTP ${response.status}`);
    const body: unknown = await response.json();
    const value =
      typeof body === "object" && body !== null && "result" in body
        ? (body.result as { value?: unknown }).value
        : undefined;
    if (!Array.isArray(value)) throw new Error("RPC answer has no account list");
    for (const entry of value as unknown[]) {
      if (entry === null) result.push(null);
      else if (isAccountInfo(entry)) result.push(Buffer.from(entry.data[0], "base64"));
      else throw new Error("RPC account is not base64 data");
    }
  }
  return result;
}

const phoenix = createPhoenixHttpClient({ retries: 4, backoffMs: 5_000 });
const exchange = await phoenix.getExchangeSnapshot();
const indexBuffers = await accounts(exchange.exchange.globalTraderIndex);
if (indexBuffers.some((b) => b === null)) throw new Error("a trader index account is missing");
const index = decodeGlobalTraderIndex(indexBuffers as Uint8Array[]);

// Each indexed trader account names its owner and the trader account's index.
const decoder = getTraderDecoder();
const owners = new Map<string, { authority: string; traderPdaIndex: number }>();
const traderAccounts = await accounts(index.entries.map((e) => e.trader));
for (const data of traderAccounts) {
  if (!data) continue;
  const trader = decoder.decode(data);
  const key = `${trader.authority}/${trader.traderPdaIndex}`;
  owners.set(key, { authority: trader.authority, traderPdaIndex: trader.traderPdaIndex });
}

const states: TraderState[] = [];
for (const { authority, traderPdaIndex } of owners.values()) {
  const state = await phoenix.getTraderState(authority, traderPdaIndex);
  if (state) states.push(state);
  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
}

// The app's history is imported lazily, so Vite stays open until the summary is done.
const vite = await createServer({
  root: webRoot,
  configFile: false,
  logLevel: "error",
  appType: "custom",
  server: { middlewareMode: true },
});
const module = (await vite.ssrLoadModule("/src/data/exchange-scan.ts")) as typeof ScanModule;
const { snapshotAt, summary, agreement } = await module.summarizeTraderStates(states);
await vite.close();

const scan = {
  label: "RECORDED",
  note: "Positions and margins as Phoenix reported them; replay tiers are MODELLED. Totals only.",
  scannedAt: new Date().toISOString(),
  snapshotAt,
  slot: exchange.slot,
  // One trader account per subaccount; Phoenix's API answers per owner and account index.
  traderAccountsIndexed: index.entries.length,
  traderOwners: owners.size,
  traderStatesRead: states.length,
  summary,
  agreement,
};
await writeFile(output, `${JSON.stringify(scan, null, 2)}\n`);
console.log(
  `${index.entries.length} trader accounts, ${states.length} states read, ` +
    `${summary.accounts} margin accounts with stock perps, $${summary.notionalUsd} notional`,
);
