import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  MarketViewSchema,
  createPhoenixHttpClient,
  toMarketContext,
  type PhoenixMarketContext,
} from "@preflyt/adapters";
import { evaluatePosition, type PositionVerdict, type Side } from "@preflyt/engine";

const fixtures = fileURLToPath(new URL("../../fixtures/", import.meta.url));
const recorded = `${fixtures}phoenix/2026-12-05/`;

export interface SyntheticPosition {
  readonly id: string;
  readonly symbol: string;
  readonly side: Side;
  readonly entryPriceUsd: string;
  readonly sizeBase: string;
  readonly collateralUsd: string;
  readonly evaluatedAt: string;
}

export interface SyntheticVerdict {
  readonly position: SyntheticPosition;
  readonly market: PhoenixMarketContext;
  readonly verdict: PositionVerdict;
}

/** NVDA market context from the 5 Dec recording, read through the same client as live data. */
export async function recordedNvdaContext(): Promise<PhoenixMarketContext> {
  const read = (name: string) => readFileSync(`${recorded}${name}`, "utf8");
  const client = createPhoenixHttpClient({
    fetch: async () => new Response(read("market-calendar-NVDA.json"), { status: 200 }),
  });
  const calendar = await client.getMarketCalendar("NVDA");
  const market = MarketViewSchema.parse(JSON.parse(read("market-NVDA.json")));
  const stats = JSON.parse(read("markets-stats-latest.json")) as {
    markets: Array<{ symbol: string; mark_price: number }>;
  };
  const mark = stats.markets.find((m) => m.symbol === "NVDA")?.mark_price;
  if (mark === undefined) throw new Error("NVDA missing from recorded stats");
  return toMarketContext(market, calendar, mark);
}

export function loadSyntheticPositions(): SyntheticPosition[] {
  const file = JSON.parse(readFileSync(`${fixtures}positions/synthetic.json`, "utf8")) as {
    label: string;
    positions: SyntheticPosition[];
  };
  if (file.label !== "SYNTHETIC") throw new Error("positions fixture must be labelled SYNTHETIC");
  return file.positions;
}

export async function evaluateSyntheticPositions(): Promise<SyntheticVerdict[]> {
  const market = await recordedNvdaContext();
  return loadSyntheticPositions().map((position) => {
    if (position.symbol !== market.context.symbol) {
      throw new Error(`No recorded market for ${position.symbol}`);
    }
    const verdict = evaluatePosition(position, market.context, new Date(position.evaluatedAt));
    return { position, market, verdict };
  });
}
