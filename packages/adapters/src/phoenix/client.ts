import { ApiError, createJsonGetter, type HttpOptions } from "../http.js";
import {
  CalendarDocumentSchema,
  CandleListSchema,
  MarketCalendarResponseSchema,
  MarketListSchema,
  MarketStatsHistorySchema,
  MarketStatsListSchema,
  MarketViewSchema,
  MarkPriceSchema,
  NextTransitionSchema,
  OrderbookSchema,
  ExchangeSnapshotSchema,
  TraderStateSchema,
  type CalendarDocument,
  type Candle,
  type MarketStats,
  type MarketStatsPoint,
  type MarketView,
  type MarkPrice,
  type NextTransition,
  type Orderbook,
  type ExchangeSnapshot,
  type TraderState,
} from "./schemas.js";

export const PHOENIX_API_BASE_URL = "https://perp-api.phoenix.trade";

/** Bar sizes the candles endpoint accepts (docs: WebSocket API, candles channel). */
export type CandleTimeframe = "1m" | "5m" | "15m" | "30m" | "1h" | "4h" | "1d";

export interface CandleQuery {
  readonly symbol: string;
  readonly timeframe: CandleTimeframe;
  readonly startTimeMs: number;
  readonly endTimeMs: number;
  readonly limit?: number;
}

export interface StatsHistoryQuery {
  readonly symbol: string;
  readonly timeframe: CandleTimeframe;
  readonly start: Date;
  readonly end: Date;
  /** At most 10 000 per request (API limit). */
  readonly limit?: number;
}

export interface MarketCalendar {
  readonly calendarId: string;
  readonly contentSha256: string;
  readonly loadedAt: string;
  readonly document: CalendarDocument;
}

/** Read-only view of Phoenix's public API. Implemented over HTTP and by test fakes. */
export interface PhoenixClient {
  listMarkets(): Promise<MarketView[]>;
  getMarket(symbol: string): Promise<MarketView>;
  getMarkPrice(symbol: string): Promise<MarkPrice>;
  /** The public order book; while closed it is what Phoenix's internal price is built from. */
  getOrderbook(symbol: string): Promise<Orderbook>;
  /** The exchange's program and trader-index accounts, as Phoenix publishes them. */
  getExchangeSnapshot(): Promise<ExchangeSnapshot>;
  /** Latest stats for every market in one request; prefer it to per-market polling. */
  listLatestMarketStats(): Promise<MarketStats[]>;
  getCandles(query: CandleQuery): Promise<Candle[]>;
  /** Sampled mark and index (spot) prices; one page of at most `limit` points. */
  getMarketStatsHistory(query: StatsHistoryQuery): Promise<MarketStatsPoint[]>;
  getMarketCalendar(symbol: string): Promise<MarketCalendar>;
  getNextTransition(symbol: string): Promise<NextTransition>;
  /** Every subaccount of the authority's trader account; null when it has none. */
  getTraderState(authority: string, traderPdaIndex?: number): Promise<TraderState | null>;
}

const SYMBOL_PATTERN = /^[A-Za-z0-9]{1,16}$/;
// Base58 alphabet, 32 to 44 characters: the shape of a Solana public key.
const PUBKEY_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function assertSymbol(symbol: string): string {
  if (!SYMBOL_PATTERN.test(symbol)) throw new RangeError(`Invalid market symbol: ${symbol}`);
  return symbol;
}

function assertPubkey(pubkey: string): string {
  if (!PUBKEY_PATTERN.test(pubkey)) throw new RangeError("Invalid Solana public key");
  return pubkey;
}

export function createPhoenixHttpClient(options: Partial<HttpOptions> = {}): PhoenixClient {
  const getJson = createJsonGetter({ baseUrl: PHOENIX_API_BASE_URL, ...options });

  return {
    listMarkets: () => getJson("/v1/view/exchange/markets", MarketListSchema),

    getMarket: (symbol) =>
      getJson(`/v1/view/exchange/market/${assertSymbol(symbol)}`, MarketViewSchema),

    getMarkPrice: (symbol) =>
      getJson(`/v1/market/${assertSymbol(symbol)}/mark-price`, MarkPriceSchema),

    getOrderbook: (symbol) =>
      getJson(`/v1/view/orderbook/${assertSymbol(symbol)}`, OrderbookSchema),

    getExchangeSnapshot: () => getJson("/v1/exchange/snapshot", ExchangeSnapshotSchema),

    listLatestMarketStats: async () =>
      (await getJson("/v1/markets/stats/latest", MarketStatsListSchema)).markets,

    getCandles: ({ symbol, timeframe, startTimeMs, endTimeMs, limit }) => {
      const params = new URLSearchParams({
        timeframe,
        startTime: String(startTimeMs),
        endTime: String(endTimeMs),
      });
      if (limit !== undefined) params.set("limit", String(limit));
      return getJson(`/v1/candles/${assertSymbol(symbol)}?${params.toString()}`, CandleListSchema);
    },

    getMarketStatsHistory: async ({ symbol, timeframe, start, end, limit }) => {
      const params = new URLSearchParams({
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        timeframe,
        limit: String(limit ?? 10_000),
      });
      const path = `/v1/market/${assertSymbol(symbol)}/stats?${params.toString()}`;
      return (await getJson(path, MarketStatsHistorySchema)).stats;
    },

    getMarketCalendar: async (symbol) => {
      const response = await getJson(
        `/v1/market/${assertSymbol(symbol)}/market-calendar`,
        MarketCalendarResponseSchema,
      );
      // The calendar arrives as a JSON string inside the JSON body.
      const document = CalendarDocumentSchema.parse(JSON.parse(response.rawJson));
      return {
        calendarId: response.marketCalendarId,
        contentSha256: response.contentSha256,
        loadedAt: response.loadedAt,
        document,
      };
    },

    getNextTransition: (symbol) =>
      getJson(
        `/v1/market/${assertSymbol(symbol)}/next-market-calendar-transition`,
        NextTransitionSchema,
      ),

    getTraderState: (authority, traderPdaIndex) => {
      const index = traderPdaIndex === undefined ? "" : `?traderPdaIndex=${String(traderPdaIndex)}`;
      if (traderPdaIndex !== undefined && (!Number.isInteger(traderPdaIndex) || traderPdaIndex < 0))
        throw new RangeError("traderPdaIndex must be a non-negative integer");
      const path = `/v1/trader/state/${assertPubkey(authority)}${index}`;
      return getJson(path, TraderStateSchema).catch((error: unknown) => {
        // Phoenix answers 404 for a wallet that never opened a trader account.
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      });
    },
  };
}
