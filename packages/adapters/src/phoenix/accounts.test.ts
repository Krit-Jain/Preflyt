import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { toVenueAccounts } from "./accounts.js";
import { TraderStateSchema } from "./schemas.js";

const state = TraderStateSchema.parse(
  JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL("../../../../fixtures/phoenix/synthetic/trader-state.json", import.meta.url),
      ),
      "utf8",
    ),
  ),
);
// Lot decimals as Phoenix lists them on 6 Dec 2026; SOL left out, as the web app knows only equities.
const decimals: Record<string, number> = { NVDA: 3, TSLA: 3, SPY: 3, AAPL: 3 };
const accounts = toVenueAccounts(state, (s) => decimals[s]);

describe("toVenueAccounts", () => {
  it("returns the cross account and each isolated subaccount that holds a position", () => {
    expect(accounts.map((a) => [a.subaccountIndex, a.effectiveCollateralUsd, a.riskState])).toEqual(
      [
        [0, "200", "healthy"],
        [1, "29.44", "healthy"],
      ],
    );
  });

  it("converts signed base lots to a side and a size in shares", () => {
    expect(accounts[0]?.positions.map((p) => [p.symbol, p.side, p.sizeBase])).toEqual([
      // 10 000 lots at 3 decimals = 10; −2 000 = a 2-share short.
      ["NVDA", "long", "10"],
      ["TSLA", "short", "2"],
      ["SPY", "long", "1.5"],
    ]);
  });

  it("keeps Phoenix's liquidation price and margin figures", () => {
    const [nvda, tsla] = accounts[0]?.positions ?? [];
    expect(nvda).toMatchObject({
      entryPriceUsd: "133.66",
      liquidationPriceUsd: "121.81",
      positionValueUsd: "1335.5",
      maintenanceMarginUsd: "33.39",
    });
    // A short's position value is negative in Phoenix's response; size carries the side.
    expect(tsla?.positionValueUsd).toBe("816.04");
  });

  it("keeps Phoenix's initial, order and backstop margin when the answer carries them", () => {
    const withTiers = TraderStateSchema.parse({
      // The system program's key: valid in shape, nobody's wallet.
      authority: "11111111111111111111111111111111",
      traderPdaIndex: 0,
      slot: 1,
      snapshot: {
        subaccounts: [
          {
            subaccountIndex: 0,
            margin: {
              effectiveCollateral: "100",
              maintenanceMargin: "25",
              riskState: "healthy",
              positions: {
                NVDA: {
                  positionValue: "1000",
                  initialMargin: { value: 50000000, decimals: 6, ui: "50.000000" },
                  limitOrderMargin: "8",
                  maintenanceMargin: "25",
                  backstopMargin: "10",
                  liquidationPrice: "-1",
                },
              },
            },
            positions: [
              {
                symbol: "NVDA",
                basePositionLots: "7500",
                entryPriceTicks: "13300",
                entryPriceUsd: "133",
                stopLossTriggers: [],
                conditionalStopLossTriggers: [],
              },
            ],
          },
        ],
      },
    });
    const [p] = toVenueAccounts(withTiers, (s) => decimals[s])[0]?.positions ?? [];
    expect([p?.initialMarginUsd, p?.limitOrderMarginUsd, p?.backstopMarginUsd]).toEqual([
      "50",
      "8",
      "10",
    ]);
    // The synthetic example predates these fields; they stay absent rather than invented.
    expect(accounts[0]?.positions[0]?.backstopMarginUsd).toBeUndefined();
  });

  it("converts stop triggers from ticks with the position's own price per tick", () => {
    // 12 550 ticks × (133.66 / 13 366) = 125.50; TSLA 42 000 × (400 / 40 000) = 420.
    expect(accounts[0]?.positions.map((p) => p.stopLossPriceUsd)).toEqual(["125.5", "420", null]);
    expect(accounts[1]?.positions[0]?.stopLossPriceUsd).toBe("330");
  });

  it("lists positions it cannot size by symbol, and treats -1 as no liquidation price", () => {
    expect(accounts[0]?.otherSymbols).toEqual(["SOL"]);
    const withSol = toVenueAccounts(state, (s) => (s === "SOL" ? 2 : decimals[s]));
    const sol = withSol[0]?.positions.find((p) => p.symbol === "SOL");
    expect(sol).toMatchObject({ sizeBase: "3", liquidationPriceUsd: null });
  });

  it("uses the stop that fires first", () => {
    const twoStops = TraderStateSchema.parse({
      ...state,
      snapshot: {
        subaccounts: [
          {
            ...state.snapshot.subaccounts[1],
            positions: [
              {
                symbol: "AAPL",
                basePositionLots: "1000",
                entryPriceTicks: "34000",
                entryPriceUsd: "340.00",
                stopLossTriggers: [{ status: "active", trigger: { triggerPriceTicks: "32000" } }],
                conditionalStopLossTriggers: [
                  { status: "active", trigger: { triggerPriceTicks: "33500" } },
                ],
              },
            ],
          },
        ],
      },
    });
    // A long's stops fire as the mark falls, so the higher one (335) fires first.
    expect(toVenueAccounts(twoStops, (s) => decimals[s])[0]?.positions[0]?.stopLossPriceUsd).toBe(
      "335",
    );
  });

  it("ignores a stop whose status is not active", () => {
    const sub = state.snapshot.subaccounts[1];
    const stops = (status: string) =>
      TraderStateSchema.parse({
        ...state,
        snapshot: {
          subaccounts: [
            {
              ...sub,
              positions: [
                {
                  symbol: "AAPL",
                  basePositionLots: "1000",
                  entryPriceTicks: "34000",
                  entryPriceUsd: "340.00",
                  stopLossTriggers: [{ status, trigger: { triggerPriceTicks: "32000" } }],
                  conditionalStopLossTriggers: [],
                },
              ],
            },
          ],
        },
      });
    const first = (status: string) =>
      toVenueAccounts(stops(status), (s) => decimals[s])[0]?.positions[0]?.stopLossPriceUsd;
    expect([first("active"), first("cancelled")]).toEqual(["320", null]);
  });
});

describe("toVenueAccounts resting orders", () => {
  const order = (side: string, priceUsd: string, lots: string, extra: object = {}) => ({
    side,
    priceUsd,
    sizeRemainingLots: lots,
    reduceOnly: false,
    status: "active",
    ...extra,
  });
  const parsed = TraderStateSchema.parse({
    authority: "11111111111111111111111111111111",
    traderPdaIndex: 0,
    slot: 1,
    snapshot: {
      subaccounts: [
        {
          subaccountIndex: 0,
          margin: {
            effectiveCollateral: "100",
            maintenanceMargin: "25",
            riskState: "healthy",
            positions: {
              NVDA: { positionValue: "1000", maintenanceMargin: "25", liquidationPrice: "-1" },
            },
          },
          positions: [
            {
              symbol: "NVDA",
              basePositionLots: "7500",
              entryPriceTicks: "13300",
              entryPriceUsd: "133",
              stopLossTriggers: [],
              conditionalStopLossTriggers: [],
            },
          ],
          orders: [
            {
              symbol: "NVDA",
              orders: [
                order("ask", "140.5", "2500", { reduceOnly: true }),
                order("bid", "120", "1000", { status: "cancelled" }),
              ],
            },
            { symbol: "TSLA", orders: [order("bid", "400", "1000")] },
          ],
        },
      ],
    },
  });

  it("keeps this market's active orders, sized in shares", () => {
    const [p] = toVenueAccounts(parsed, (s) => decimals[s])[0]?.positions ?? [];
    expect(p?.orders).toEqual([
      { side: "ask", priceUsd: "140.5", sizeBase: "2.5", reduceOnly: true },
    ]);
  });

  it("leaves orders absent when Phoenix lists none", () => {
    expect(accounts[0]?.positions[0]?.orders).toBeUndefined();
  });
});
