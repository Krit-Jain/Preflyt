import {
  createPhoenixHttpClient,
  type MarketCalendar,
  type MarketStats,
  type MarketView,
  type Orderbook,
  OrderbookSchema,
  type PhoenixClient,
  type TraderState,
  TraderStateSchema,
} from "@preflyt/adapters";

/** Provenance of a whole snapshot; every number shown from it carries this label. */
export type DataMode = "LIVE" | "RECORDED";

/** When the bundled snapshot was fetched (fixtures/README.md). */
export const RECORDINGS = {
  "2026-12-05": "2026-12-05T20:59:34Z",
  // The stats were fetched first; the 52 books followed within 90 seconds.
  "2026-12-06": "2026-12-06T13:02:33Z",
} as const;
export type RecordingId = keyof typeof RECORDINGS;
/** The recording the app's offline mode shows. */
export const LATEST_RECORDING: RecordingId = "2026-12-06";

export interface MarketSnapshot {
  readonly mode: DataMode;
  /** When the data was fetched from Phoenix. */
  readonly retrievedAt: string;
  /** Equity and ETF perps only, sorted by symbol. */
  readonly markets: readonly MarketView[];
  readonly stats: ReadonlyMap<string, MarketStats>;
  /** Phoenix calendars by calendar id. */
  readonly calendars: ReadonlyMap<string, MarketCalendar>;
  /** Every Phoenix market's published risk factors, crypto included, for cross-margin accounts. */
  readonly riskFactors: ReadonlyMap<string, MarketView["riskFactors"]>;
  /** Order books recorded with the snapshot; live books are read separately. */
  readonly books?: ReadonlyMap<string, Orderbook>;
}

/** Calendar id Phoenix uses when a market does not name one (all equities name it today). */
const DEFAULT_CALENDAR = "us_equities_extended";

export function calendarIdOf(market: MarketView): string {
  return market.metadata?.calendar?.id ?? DEFAULT_CALENDAR;
}

async function loadSnapshot(
  client: PhoenixClient,
  mode: DataMode,
  retrievedAt: string,
): Promise<MarketSnapshot> {
  const [all, stats] = await Promise.all([client.listMarkets(), client.listLatestMarketStats()]);
  const markets = all
    .filter((m) => m.metadata?.assetClass === "equities")
    .sort((a, b) => a.symbol.localeCompare(b.symbol));

  // One calendar request per distinct calendar, through any market that uses it.
  const calendars = new Map<string, MarketCalendar>();
  for (const market of markets) {
    const id = calendarIdOf(market);
    if (!calendars.has(id)) calendars.set(id, await client.getMarketCalendar(market.symbol));
  }
  return {
    mode,
    retrievedAt,
    markets,
    stats: new Map(stats.map((s) => [s.symbol, s])),
    calendars,
    riskFactors: new Map(all.map((m) => [m.symbol, m.riskFactors])),
  };
}

const liveClient = createPhoenixHttpClient({ retries: 2, backoffMs: 800, timeoutMs: 10_000 });

export function loadLiveSnapshot(): Promise<MarketSnapshot> {
  return loadSnapshot(liveClient, "LIVE", new Date().toISOString());
}

/**
 * The bundled recording, parsed by the same client and schemas as live data so a
 * recorded value is validated exactly like a live one. No network is used.
 */
export async function loadRecordedSnapshot(
  id: RecordingId = LATEST_RECORDING,
): Promise<MarketSnapshot> {
  // Loaded on demand: the recording is only downloaded when it is used.
  const [markets, stats, calendar] = await Promise.all([
    id === "2026-12-05"
      ? import("../../../../fixtures/phoenix/snapshot-2026-12-05/markets.json?raw")
      : import("../../../../fixtures/phoenix/snapshot-2026-12-06/markets.json?raw"),
    id === "2026-12-05"
      ? import("../../../../fixtures/phoenix/snapshot-2026-12-05/markets-stats-latest.json?raw")
      : import("../../../../fixtures/phoenix/snapshot-2026-12-06/markets-stats-latest.json?raw"),
    import("../../../../fixtures/phoenix/2026-12-05/market-calendar-NVDA.json?raw"),
  ]);
  const recorded = createPhoenixHttpClient({
    retries: 0,
    fetch: (url) => {
      const path = new URL(url).pathname;
      const body =
        path === "/v1/view/exchange/markets"
          ? markets.default
          : path === "/v1/markets/stats/latest"
            ? stats.default
            : path.endsWith("/market-calendar")
              ? calendar.default
              : null;
      return Promise.resolve(
        body === null ? new Response("not recorded", { status: 404 }) : new Response(body),
      );
    },
  });
  const snapshot = await loadSnapshot(recorded, "RECORDED", RECORDINGS[id]);
  if (id === "2026-12-05") return snapshot;
  const file = await import("../../../../fixtures/phoenix/snapshot-2026-12-06/orderbooks.json?raw");
  const { books } = JSON.parse(file.default) as { books: Record<string, unknown> };
  // Validated with the same schema as a live book.
  const parsed = new Map(
    Object.entries(books).map(([symbol, book]) => [symbol, OrderbookSchema.parse(book)]),
  );
  return { ...snapshot, books: parsed };
}

/**
 * Every trader account of a wallet, live only: wallets are never recorded. An
 * authority can hold more than one trader account (PDA index 0 and 1 are read);
 * an empty list means Phoenix has none for it.
 */
export async function loadTraderStates(address: string): Promise<TraderState[]> {
  const found = await Promise.all([
    liveClient.getTraderState(address),
    liveClient.getTraderState(address, 1),
  ]);
  return found.filter((s): s is TraderState => s !== null);
}

/**
 * An invented trader state, for trying the account check without a Phoenix
 * account or a network. Everything computed from it is labelled SYNTHETIC.
 */
export async function loadSyntheticTraderState(): Promise<TraderState> {
  const raw = await import("../../../../fixtures/phoenix/synthetic/trader-state.json?raw");
  return TraderStateSchema.parse(JSON.parse(raw.default));
}
