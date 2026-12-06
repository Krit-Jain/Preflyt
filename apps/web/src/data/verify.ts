import recorded from "../../../../fixtures/phoenix/2026-12-06/exchange-snapshot.json";
import {
  ExchangeSnapshotSchema,
  createPhoenixHttpClient,
  SOLANA_BROWSER_RPC_URL,
  createSolanaReader,
  type AccountsAt,
  type ExchangeSnapshot,
} from "@preflyt/adapters";
import type { DataMode } from "./source.js";

const client = createPhoenixHttpClient({ retries: 1, backoffMs: 1000, timeoutMs: 8_000 });
// Solana's own public endpoint refuses web pages; another node can be set at build time.
const reader = createSolanaReader({
  url: import.meta.env["VITE_SOLANA_RPC_URL"]
    ? String(import.meta.env["VITE_SOLANA_RPC_URL"])
    : SOLANA_BROWSER_RPC_URL,
});

/** The Solana node the page asks. */
export const SOLANA_HOST = reader.host;

/** Phoenix's program and trader index, as Phoenix's API names them; recorded offline. */
export async function loadExchangeAccounts(mode: DataMode): Promise<ExchangeSnapshot> {
  return mode === "LIVE" ? client.getExchangeSnapshot() : ExchangeSnapshotSchema.parse(recorded);
}

/** Asks Solana itself who owns each account: no Phoenix server in between. */
export function readAccountOwners(keys: readonly string[]): Promise<AccountsAt> {
  return reader.getAccountsMeta(keys);
}
