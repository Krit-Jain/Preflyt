import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createPhoenixHttpClient, type MarketCalendar } from "./client.js";
import { MarketViewSchema, TraderViewSchema, type MarketView } from "./schemas.js";
import { toMarketContext, toVenueAccount, toVenuePositions } from "./to-engine.js";

const dir = fileURLToPath(new URL("../../../../fixtures/phoenix/2026-12-05/", import.meta.url));
const read = (name: string) => readFileSync(`${dir}${name}`, "utf8");
const market = (): MarketView => MarketViewSchema.parse(JSON.parse(read("market-NVDA.json")));

async function calendar(): Promise<MarketCalendar> {
  const client = createPhoenixHttpClient({
    fetch: async () => new Response(read("market-calendar-NVDA.json"), { status: 200 }),
  });
  return client.getMarketCalendar("NVDA");
}

describe("toMarketContext", () => {
  it("uses the venue's live band and last external price while closed", async () => {
    const result = toMarketContext(market(), await calendar(), 132.62);

    expect(result.boundSource).toBe("venue-band");
    expect(result.referenceSource).toBe("last-external-price");
    expect(result.context.referencePriceUsd).toBe("133.660");
    // 6.680 / 133.660
    expect(String(result.context.boundFraction).slice(0, 10)).toBe("0.04997755");
    expect(String(result.context.risk.maintenanceFraction)).toBe("0.5");
    expect(result.context.calendar.timeZone).toBe("America/New_York");
    expect(result.context.earningsDates).toEqual([{ date: "2027-02-24", time: "amc" }]);
  });

  it("falls back to the documented 1 / max-leverage rule when no band is published", async () => {
    const open = { ...market(), commodityMetadata: null };
    const result = toMarketContext(open, await calendar(), "140.10");

    expect(result.boundSource).toBe("documented-rule");
    expect(result.referenceSource).toBe("current-mark");
    expect(result.context.referencePriceUsd).toBe("140.10");
    expect(String(result.context.boundFraction)).toBe("0.05");
  });
});

describe("toVenuePositions", () => {
  const view = TraderViewSchema.parse(
    JSON.parse(
      readFileSync(
        fileURLToPath(
          new URL("../../../../fixtures/phoenix/synthetic/trader-view.json", import.meta.url),
        ),
        "utf8",
      ),
    ),
  );

  it("maps signed sizes to sides, drops closed positions and keeps Phoenix's liquidation price", () => {
    expect(toVenuePositions(view)).toEqual([
      {
        symbol: "NVDA",
        side: "long",
        sizeBase: "10",
        entryPriceUsd: "133.66",
        liquidationPriceUsd: "121.81",
      },
      {
        symbol: "TSLA",
        side: "short",
        sizeBase: "2",
        entryPriceUsd: "400",
        liquidationPriceUsd: "463.88",
      },
      {
        symbol: "SPY",
        side: "long",
        sizeBase: "1.5",
        entryPriceUsd: "680.25",
        liquidationPriceUsd: "647.15",
      },
      // Not a stock perp: the adapter keeps it; the app decides what to check. Phoenix
      // reports "-1" (no boundary), which maps to null with no modelled substitute.
      {
        symbol: "SOL",
        side: "long",
        sizeBase: "3",
        entryPriceUsd: "150",
        liquidationPriceUsd: null,
      },
    ]);
  });

  it("keeps the account's margin figures and each position's stop loss", () => {
    const account = toVenueAccount(view);
    expect(account).toMatchObject({
      riskState: "healthy",
      effectiveCollateralUsd: "200",
      maintenanceMarginUsd: "85.49",
    });
    expect(
      account.positions.map((p) => [p.symbol, p.maintenanceMarginUsd, p.stopLossPriceUsd]),
    ).toEqual([
      ["NVDA", "33.39", "125.5"],
      ["TSLA", "20.4", "420"],
      // No stop-loss field at all is the same as none configured.
      ["SPY", "27.2", null],
      ["SOL", "4.5", null],
    ]);
  });
});
