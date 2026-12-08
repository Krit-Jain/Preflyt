import recorded from "../../../../fixtures/research/exchange-scan.json";
import tradingDay from "../../../../fixtures/research/exchange-scan-trading-day.json";
import type { MarginAgreement } from "../model/agreement.js";
import type { ExchangeSummary } from "../model/exchange.js";

/** The last `pnpm scan:exchange` run: totals over every active Phoenix trader, no addresses. */
export interface ExchangeScan {
  readonly scannedAt: string;
  readonly slot: number;
  readonly traderAccountsIndexed: number;
  readonly traderOwners: number;
  readonly traderStatesRead: number;
  readonly summary: ExchangeSummary;
  readonly agreement: MarginAgreement;
}

export const EXCHANGE_SCAN: ExchangeScan = recorded;

/** The same scan repeated while the market was open, to check the margin model a second time. */
export const TRADING_DAY_SCAN: ExchangeScan = tradingDay;
