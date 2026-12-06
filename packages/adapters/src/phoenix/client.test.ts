import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ApiError, type FetchLike } from "../http.js";
import { createPhoenixHttpClient } from "./client.js";

const fixtureDir = fileURLToPath(
  new URL("../../../../fixtures/phoenix/2026-12-05/", import.meta.url),
);
const fixture = (name: string) => readFileSync(`${fixtureDir}${name}`, "utf8");

// The Solana system program: a valid public key that is not anyone's wallet.
const SYSTEM_PROGRAM = "11111111111111111111111111111111";

/** Serves recorded responses by path, and records every requested URL. */
function fakeFetch(routes: Record<string, string>) {
  const requested: string[] = [];
  const fetchImpl: FetchLike = async (input) => {
    requested.push(input);
    const path = input.replace("https://perp-api.phoenix.trade", "").split("?")[0] ?? "";
    const body = routes[path];
    return body === undefined
      ? new Response("not found", { status: 404 })
      : new Response(body, { status: 200 });
  };
  return { fetchImpl, requested };
}

describe("createPhoenixHttpClient", () => {
  it("parses a recorded equity market in the closed period", async () => {
    const { fetchImpl } = fakeFetch({
      "/v1/view/exchange/market/NVDA": fixture("market-NVDA.json"),
    });
    const market = await createPhoenixHttpClient({ fetch: fetchImpl }).getMarket("NVDA");

    expect(market.symbol).toBe("NVDA");
    expect(market.marketPubkey).toBe("AzySnZQCNjkQMtm5ZDd2FjKYTjBoNb5Bv5Dsm3WyRkbj");
    expect(market.leverageTiers[0]?.maxLeverage).toBe(20);
    expect(market.riskFactors.maintenanceBps).toBe(5000);
    expect(market.commodityMetadata?.status).toBe("afterHours");
    expect(market.commodityMetadata?.lastKnownIndexPrice?.ui).toBe("133.660");
    expect(market.commodityMetadata?.markPriceBand?.min.ui).toBe("126.980");
    expect(market.metadata?.calendar?.id).toBe("us_equities_extended");
    expect(market.metadata?.classifications).toEqual(["featured"]);
    expect(market.metadata?.earningsDatesV2?.[0]).toEqual({ date: "2027-02-24", time: "amc" });
  });

  it("unwraps the calendar document embedded as a JSON string", async () => {
    const { fetchImpl } = fakeFetch({
      "/v1/market/NVDA/market-calendar": fixture("market-calendar-NVDA.json"),
    });
    const calendar = await createPhoenixHttpClient({ fetch: fetchImpl }).getMarketCalendar("NVDA");

    expect(calendar.calendarId).toBe("us_equities_extended");
    expect(calendar.document.weekly_schedule["Sun"]?.["OVERNIGHT"]).toEqual([
      { start: "20:00:00", end: "00:00:00" },
    ]);
    expect(Object.keys(calendar.document.date_overrides)).toContain("2026-12-25");
  });

  it("builds the candle query with millisecond bounds", async () => {
    const { fetchImpl, requested } = fakeFetch({
      "/v1/candles/NVDA": fixture("candles-1h-NVDA.json"),
    });
    const candles = await createPhoenixHttpClient({ fetch: fetchImpl }).getCandles({
      symbol: "NVDA",
      timeframe: "1h",
      startTimeMs: 1_000,
      endTimeMs: 2_000,
    });

    expect(candles).toHaveLength(6);
    expect(requested[0]).toBe(
      "https://perp-api.phoenix.trade/v1/candles/NVDA?timeframe=1h&startTime=1000&endTime=2000",
    );
  });

  it("parses an order book recorded while the market was closed", async () => {
    const recorded = readFileSync(
      fileURLToPath(
        new URL("../../../../fixtures/phoenix/2026-12-06/orderbook-NVDA.json", import.meta.url),
      ),
      "utf8",
    );
    const { fetchImpl, requested } = fakeFetch({ "/v1/view/orderbook/NVDA": recorded });
    const book = await createPhoenixHttpClient({ fetch: fetchImpl }).getOrderbook("NVDA");

    expect(requested[0]).toBe("https://perp-api.phoenix.trade/v1/view/orderbook/NVDA");
    expect(book.bids[0]).toEqual([135.77, 7.49]);
    // Best first on both sides, and never crossed.
    expect(book.bids[1]?.[0]).toBeLessThan(135.77);
    expect(book.asks[0]?.[0]).toBeGreaterThan(135.77);
  });

  it("reads the exchange's trader index from a recorded snapshot", async () => {
    const recorded = readFileSync(
      fileURLToPath(
        new URL("../../../../fixtures/phoenix/2026-12-06/exchange-snapshot.json", import.meta.url),
      ),
      "utf8",
    );
    const { fetchImpl } = fakeFetch({ "/v1/exchange/snapshot": recorded });
    const snapshot = await createPhoenixHttpClient({ fetch: fetchImpl }).getExchangeSnapshot();

    expect(snapshot.exchange.programId).toBe("EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih");
    expect(snapshot.exchange.globalTraderIndex).toEqual([
      "HCrPXLByGqRh2szQi3gj7oRdRVBNi1gccAyn4CQCT3HK",
    ]);
  });

  it("rejects a snapshot without a trader index", async () => {
    const { fetchImpl } = fakeFetch({
      "/v1/exchange/snapshot": JSON.stringify({
        slot: 1,
        exchange: { programId: SYSTEM_PROGRAM, globalTraderIndex: [] },
      }),
    });
    await expect(
      createPhoenixHttpClient({ fetch: fetchImpl }).getExchangeSnapshot(),
    ).rejects.toThrow();
  });

  it("parses next transition and mark price", async () => {
    const { fetchImpl } = fakeFetch({
      "/v1/market/NVDA/next-market-calendar-transition": fixture("next-transition-NVDA.json"),
      "/v1/market/NVDA/mark-price": fixture("mark-price-NVDA.json"),
    });
    const client = createPhoenixHttpClient({ fetch: fetchImpl });

    const next = await client.getNextTransition("NVDA");
    expect(next.utcNextTransition).toBe("2026-12-07T01:00:00Z");
    expect(next.currentState).toBe("afterHours");
    expect((await client.getMarkPrice("NVDA")).markPrice.price).toBeGreaterThan(0);
  });

  it("lists latest stats for every market in one request", async () => {
    const { fetchImpl, requested } = fakeFetch({
      "/v1/markets/stats/latest": fixture("markets-stats-latest.json"),
    });
    const stats = await createPhoenixHttpClient({ fetch: fetchImpl }).listLatestMarketStats();

    expect(requested).toHaveLength(1);
    const nvda = stats.find((s) => s.symbol === "NVDA");
    expect(nvda?.mark_price).toBeGreaterThan(0);
    expect(nvda?.oracle_price).toBeGreaterThan(0);
  });

  it("reads mark and index (spot) history across the 30 Nov reopen", async () => {
    const { fetchImpl, requested } = fakeFetch({
      "/v1/market/NVDA/stats": fixture("stats-history-5m-NVDA-reopen-2026-11-30.json"),
    });
    const points = await createPhoenixHttpClient({ fetch: fetchImpl }).getMarketStatsHistory({
      symbol: "NVDA",
      timeframe: "5m",
      start: new Date("2026-11-30T00:40:00Z"),
      end: new Date("2026-11-30T01:30:00Z"),
    });

    expect(requested[0]).toContain("start_time=2026-11-30T00%3A40%3A00.000Z");
    expect(requested[0]).toContain("timeframe=5m");
    const atReopen = points.find((p) => p.timestamp === "2026-11-30T01:00:00Z");
    expect(atReopen).toMatchObject({ mark_price: 151.56, spot_price: 151.55 });
  });

  it("reads every subaccount of a trader account", async () => {
    const body = readFileSync(
      fileURLToPath(
        new URL("../../../../fixtures/phoenix/synthetic/trader-state.json", import.meta.url),
      ),
      "utf8",
    );
    const { fetchImpl, requested } = fakeFetch({ [`/v1/trader/state/${SYSTEM_PROGRAM}`]: body });
    const client = createPhoenixHttpClient({ fetch: fetchImpl });
    const state = await client.getTraderState(SYSTEM_PROGRAM);

    expect(requested[0]).toBe(`https://perp-api.phoenix.trade/v1/trader/state/${SYSTEM_PROGRAM}`);
    expect(
      state?.snapshot.subaccounts.map((s) => [s.subaccountIndex, s.positions?.length]),
    ).toEqual([
      [0, 4],
      [1, 1],
      // An empty subaccount carries no margin or positions at all.
      [2, undefined],
    ]);
    expect(state?.snapshot.subaccounts[0]?.margin?.positions["NVDA"]?.liquidationPrice).toBe(
      "121.810000",
    );

    await client.getTraderState(SYSTEM_PROGRAM, 1);
    expect(requested[1]).toBe(
      `https://perp-api.phoenix.trade/v1/trader/state/${SYSTEM_PROGRAM}?traderPdaIndex=1`,
    );
  });

  it("returns null for a wallet without a Phoenix account (HTTP 404)", async () => {
    const { fetchImpl } = fakeFetch({});
    const client = createPhoenixHttpClient({ fetch: fetchImpl });
    expect(await client.getTraderState(SYSTEM_PROGRAM)).toBeNull();
  });

  it("rejects malformed symbols and public keys before any request", async () => {
    const { fetchImpl, requested } = fakeFetch({});
    const client = createPhoenixHttpClient({ fetch: fetchImpl });

    expect(() => client.getMarket("NVDA/../x")).toThrow(RangeError);
    expect(() => client.getTraderState("not-a-key")).toThrow(RangeError);
    expect(() => client.getTraderState(SYSTEM_PROGRAM, -1)).toThrow(RangeError);
    expect(requested).toHaveLength(0);
  });

  it("fails loudly when a required field is missing", async () => {
    const broken = JSON.parse(fixture("market-NVDA.json")) as Record<string, unknown>;
    delete broken["riskFactors"];
    const { fetchImpl } = fakeFetch({ "/v1/view/exchange/market/NVDA": JSON.stringify(broken) });

    await expect(createPhoenixHttpClient({ fetch: fetchImpl }).getMarket("NVDA")).rejects.toThrow(
      ApiError,
    );
  });
});
