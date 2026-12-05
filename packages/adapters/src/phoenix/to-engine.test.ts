import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createPhoenixHttpClient, type MarketCalendar } from "./client.js";
import { MarketViewSchema, type MarketView } from "./schemas.js";
import { toMarketContext } from "./to-engine.js";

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
