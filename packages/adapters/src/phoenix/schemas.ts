import { z } from "zod";

/**
 * Schemas for the subset of Phoenix's public REST API that Preflyt reads.
 * Every field here was confirmed against a live response on 2026-12-05
 * (see docs/verification-results.md). Unknown extra fields are allowed so
 * additive API changes do not break the app; missing required fields fail
 * loudly instead of producing silent wrong numbers.
 */

/** Integer `value` scaled by 10^`decimals`; `ui` is the same value as a decimal string. */
export const ScaledDecimalSchema = z.object({
  value: z.number().int(),
  decimals: z.number().int().nonnegative(),
  ui: z.string(),
});
export type ScaledDecimal = z.infer<typeof ScaledDecimalSchema>;

const PriceBandSchema = z.object({ min: ScaledDecimalSchema, max: ScaledDecimalSchema });

/**
 * Session state for real-world-asset markets. Only `afterHours` has been
 * observed so far; the open-session shape is logged in docs/UNVERIFIED.md,
 * so band fields stay optional.
 */
export const RwaSessionMetadataSchema = z.object({
  isReopen: z.boolean(),
  isAfterHours: z.boolean(),
  status: z.string(),
  afterHoursRadius: ScaledDecimalSchema.nullish(),
  lastKnownIndexPrice: ScaledDecimalSchema.nullish(),
  markPriceBand: PriceBandSchema.nullish(),
  executionPriceBand: PriceBandSchema.nullish(),
  lastIndexExpiryTimestamp: z.number().int().nullish(),
});
export type RwaSessionMetadata = z.infer<typeof RwaSessionMetadataSchema>;

const LeverageTierSchema = z.object({
  maxLeverage: z.number().positive(),
  maxSizeBaseLots: z.number().int().nonnegative(),
  /** Share of a resting order's margin increase charged, in bps; absent from older answers. */
  limitOrderRiskFactorBps: z.number().int().nonnegative().optional(),
});

const RiskFactorsSchema = z.object({
  maintenanceBps: z.number().int().nonnegative(),
  backstopBps: z.number().int().nonnegative(),
  highRiskBps: z.number().int().nonnegative(),
  /** Share of positive unrealised PnL counted as collateral (10 000 = all of it). */
  upnlBps: z.number().int().nonnegative(),
  cancelOrderBps: z.number().int().nonnegative(),
});

const EarningsDateSchema = z.object({ date: z.string(), time: z.string().nullish() });

const MarketCalendarRefSchema = z.object({
  id: z.string(),
  calendarUri: z.string(),
  nextMarketTransitionUtc: z.string().nullish(),
});

export const MarketViewSchema = z.object({
  symbol: z.string(),
  /** The market's account on Solana. */
  marketPubkey: z
    .string()
    .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
    .optional(),
  marketStatus: z.string(),
  /** Price step in quote lots per base lot; one tick is tickSize × 10^baseLotsDecimals micro-dollars. */
  tickSize: z.number().int().positive().optional(),
  // Negative for some markets (e.g. kPEPE), where one lot is many base units.
  baseLotsDecimals: z.number().int(),
  takerFee: z.number().nonnegative(),
  makerFee: z.number(),
  isolatedOnly: z.boolean(),
  leverageTiers: z.array(LeverageTierSchema).min(1),
  riskFactors: RiskFactorsSchema,
  commodityMetadata: RwaSessionMetadataSchema.nullish(),
  metadata: z
    .object({
      name: z.string().nullish(),
      assetClass: z.string().nullish(),
      /** Phoenix's own tags, such as "featured" or "etf". */
      classifications: z.array(z.string()).nullish(),
      earningsDatesV2: z.array(EarningsDateSchema).nullish(),
      calendar: MarketCalendarRefSchema.nullish(),
    })
    .nullish(),
});
export type MarketView = z.infer<typeof MarketViewSchema>;

export const MarketListSchema = z.array(MarketViewSchema);

export const MarkPriceSchema = z.object({
  symbol: z.string(),
  slot: z.number().int(),
  markPrice: z.object({ price: z.number(), slot: z.number().int() }),
});
export type MarkPrice = z.infer<typeof MarkPriceSchema>;

const BookLevelSchema = z.tuple([z.number().positive(), z.number().nonnegative()]);

/** GET /v1/view/orderbook/{symbol}: levels as [price USD, size in base units], best first. */
export const OrderbookSchema = z.object({
  slot: z.number().int(),
  symbol: z.string(),
  bids: z.array(BookLevelSchema),
  asks: z.array(BookLevelSchema),
});
export type Orderbook = z.infer<typeof OrderbookSchema>;

const PubkeySchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);

/** GET /v1/exchange/snapshot: only the exchange's own on-chain accounts are read. */
export const ExchangeSnapshotSchema = z.object({
  slot: z.number().int(),
  exchange: z.object({
    programId: PubkeySchema,
    /** The accounts that index every trader account on the exchange. */
    globalTraderIndex: z.array(PubkeySchema).min(1),
  }),
});
export type ExchangeSnapshot = z.infer<typeof ExchangeSnapshotSchema>;

/**
 * Latest per-market stats. During a closed period `oracle_price` is Phoenix's
 * internal impact-priced index, not an external feed.
 */
export const MarketStatsSchema = z.object({
  symbol: z.string(),
  timestamp_ms: z.string().regex(/^\d+$/),
  mark_price: z.number(),
  oracle_price: z.number(),
  prev_day_mark_price: z.number().nullish(),
  open_interest: z.number().nullish(),
});
export type MarketStats = z.infer<typeof MarketStatsSchema>;
export const MarketStatsListSchema = z.object({ markets: z.array(MarketStatsSchema) });

/**
 * Market stats history. `spot_price` is the venue's index (oracle) price at
 * that moment: external in session, impact-priced while closed.
 */
export const MarketStatsPointSchema = z.object({
  timestamp: z.string(),
  mark_price: z.number(),
  spot_price: z.number(),
  slot: z.number().int().nullish(),
});
export type MarketStatsPoint = z.infer<typeof MarketStatsPointSchema>;
export const MarketStatsHistorySchema = z.object({
  symbol: z.string(),
  stats: z.array(MarketStatsPointSchema),
});

/** One OHLCV bar. `time` is the bar open in Unix milliseconds. `mark*` are mark-price OHLC. */
export const CandleSchema = z.object({
  time: z.number().int(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  markOpen: z.number(),
  markHigh: z.number(),
  markLow: z.number(),
  markClose: z.number(),
  volume: z.number(),
  volumeQuote: z.number(),
  tradeCount: z.number().int().nonnegative(),
});
export type Candle = z.infer<typeof CandleSchema>;
export const CandleListSchema = z.array(CandleSchema);

const SessionWindowSchema = z.object({ start: z.string(), end: z.string() });
/** Session name (e.g. CASH_SESSION, INTERNAL) to its windows for one day, in ET wall time. */
const DayScheduleSchema = z.record(z.string(), z.array(SessionWindowSchema));

export const CalendarDocumentSchema = z.object({
  id: z.string(),
  kind: z.string(),
  // Every weekday must be present; a missing day fails validation instead of reading as closed.
  weekly_schedule: z.record(
    z.enum(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]),
    DayScheduleSchema,
  ),
  date_overrides: z.record(z.string(), DayScheduleSchema).default({}),
});
export type CalendarDocument = z.infer<typeof CalendarDocumentSchema>;

export const MarketCalendarResponseSchema = z.object({
  market: z.string(),
  marketCalendarId: z.string(),
  calendarUri: z.string(),
  contentSha256: z.string(),
  loadedAt: z.string(),
  rawJson: z.string(),
});

export const NextTransitionSchema = z.object({
  market: z.string(),
  marketCalendarId: z.string(),
  utcNextTransition: z.string(),
  nextMarketState: z.string(),
  currentState: z.string(),
});
export type NextTransition = z.infer<typeof NextTransitionSchema>;

/**
 * A signed decimal. The published spec types trader values as strings, but the live
 * trader-state endpoint returns {value, decimals, ui} objects, so both are accepted.
 */
const ApiDecimalSchema = z
  .union([z.string(), z.object({ ui: z.string() })])
  .transform((v) => (typeof v === "string" ? v : v.ui))
  .pipe(z.string().regex(/^-?\d+(\.\d+)?$/));

const StopLossTriggerSchema = z.object({
  /** Not documented; every live stop on 8 Dec 2026 was "active", and only those are counted. */
  status: z.string(),
  trigger: z.object({ triggerPriceTicks: z.string().regex(/^\d+$/) }),
});

const TraderStatePositionSchema = z.object({
  symbol: z.string(),
  /** Signed size in base lots: positive long, negative short. */
  basePositionLots: z.string().regex(/^-?\d+$/),
  entryPriceTicks: z.string().regex(/^\d+$/),
  entryPriceUsd: z.string().regex(/^\d+(\.\d+)?$/),
  stopLossTriggers: z.array(StopLossTriggerSchema),
  conditionalStopLossTriggers: z.array(StopLossTriggerSchema),
});
export type TraderStatePosition = z.infer<typeof TraderStatePositionSchema>;

const PositionMarginSchema = z.object({
  positionValue: ApiDecimalSchema,
  maintenanceMargin: ApiDecimalSchema,
  /** Initial margin of the position and its resting orders together; absent from older answers. */
  initialMargin: ApiDecimalSchema.optional(),
  /** The resting orders' share of it. */
  limitOrderMargin: ApiDecimalSchema.optional(),
  /** Below this, Phoenix's backstop may take the position over. */
  backstopMargin: ApiDecimalSchema.optional(),
  /** Estimated liquidation price; "-1" when Phoenix cannot compute a boundary. */
  liquidationPrice: ApiDecimalSchema,
});

const RestingOrderSchema = z.object({
  side: z.enum(["bid", "ask"]),
  priceUsd: z.string().regex(/^\d+(\.\d+)?$/),
  sizeRemainingLots: z.string().regex(/^\d+$/),
  reduceOnly: z.boolean(),
  /** Phoenix's SDK counts only "active" orders toward margin. */
  status: z.string().optional(),
});
export type TraderRestingOrder = z.infer<typeof RestingOrderSchema>;

const SubaccountSchema = z.object({
  /** 0 is the cross-margin account; every other index is one isolated position. */
  subaccountIndex: z.number().int().nonnegative(),
  margin: z
    .object({
      effectiveCollateral: ApiDecimalSchema,
      maintenanceMargin: ApiDecimalSchema,
      riskState: z.string(),
      positions: z.record(z.string(), PositionMarginSchema),
    })
    .nullish(),
  positions: z.array(TraderStatePositionSchema).nullish(),
  /** Resting orders by market. */
  orders: z.array(z.object({ symbol: z.string(), orders: z.array(RestingOrderSchema) })).nullish(),
});
export type TraderSubaccount = z.infer<typeof SubaccountSchema>;

/** `GET /v1/trader/state/{authority}`: every subaccount of one trader account. */
export const TraderStateSchema = z.object({
  authority: z.string(),
  traderPdaIndex: z.number().int().nonnegative(),
  slot: z.number().int(),
  snapshot: z.object({ subaccounts: z.array(SubaccountSchema) }),
});
export type TraderState = z.infer<typeof TraderStateSchema>;
