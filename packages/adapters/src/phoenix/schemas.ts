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
});

const RiskFactorsSchema = z.object({
  maintenanceBps: z.number().int().nonnegative(),
  backstopBps: z.number().int().nonnegative(),
  highRiskBps: z.number().int().nonnegative(),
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
  marketStatus: z.string(),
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

const TraderPositionSchema = z.object({
  symbol: z.string(),
  /** Net size in base units: positive long, negative short. */
  positionSize: ApiDecimalSchema,
  entryPrice: ApiDecimalSchema,
  positionValue: ApiDecimalSchema,
  maintenanceMargin: ApiDecimalSchema,
  /** Estimated liquidation price; "-1" when Phoenix cannot compute a boundary. */
  liquidationPrice: ApiDecimalSchema,
  /** Best stop-loss trigger price, if one is configured. */
  stopLossPrice: ApiDecimalSchema.nullish(),
});
export type TraderPosition = z.infer<typeof TraderPositionSchema>;

/** `GET /v1/view/trader/{pubkey}`: the fields Preflyt uses. */
export const TraderViewSchema = z.object({
  authority: z.string(),
  slot: z.number().int(),
  effectiveCollateral: ApiDecimalSchema,
  maintenanceMargin: ApiDecimalSchema,
  riskState: z.string(),
  positions: z.array(TraderPositionSchema),
});
export type TraderView = z.infer<typeof TraderViewSchema>;
