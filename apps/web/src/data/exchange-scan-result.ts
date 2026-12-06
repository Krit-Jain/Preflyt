import recorded from "../../../../fixtures/research/exchange-scan.json";
import type { ExchangeSummary } from "../model/exchange.js";

/** The last `pnpm scan:exchange` run: totals over every active Phoenix trader, no addresses. */
export interface ExchangeScan {
  readonly scannedAt: string;
  readonly slot: number;
  readonly traderAccountsIndexed: number;
  readonly traderOwners: number;
  readonly traderStatesRead: number;
  readonly summary: ExchangeSummary;
}

export const EXCHANGE_SCAN: ExchangeScan = recorded;
