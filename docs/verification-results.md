# Gate V: verification results

Run on **Saturday 5 Dec 2026**, during a live Phoenix closed period (all equity markets
`afterHours`). No keys or authentication were used. Every endpoint below is a public `GET`. Raw
responses are kept in `fixtures/phoenix/2026-12-05/`.

Environment: Node 24.13, `@ellipsis-labs/rise` 0.13.0 on npm (inspected, not installed), API base
`https://perp-api.phoenix.trade`, docs `https://docs.phoenix.trade/llms-full.txt` and the OpenAPI
spec `https://docs.phoenix.trade/openapi/phoenix-public-api.json`.

## Summary

| #   | Check                                  | Result                           | Notes                                                                                                                                                                                    |
| --- | -------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1  | Market params for an equity perp       | **Pass**                         | Leverage tiers, `riskFactors.maintenanceBps`, and the live closed-period band (`afterHoursRadius`, `markPriceBand`) are all returned                                                     |
| V2  | Candles across a weekend               | **Pass**                         | Hourly and daily candles with trade **and mark** OHLC; weekend hours present. Real trading history starts June 2026 (see below)                                                          |
| V3  | Trader state by public address         | **Pass (schema)**                | `snapshot.subaccounts[].margin.positions[symbol].liquidationPrice` per the OpenAPI spec. Not yet run against a funded address                                                            |
| V4  | Rules confirmed in Phoenix docs        | **Pass, pending human sign-off** | Session window, band = 1/max leverage applied to mark, instant reopen snap, holiday calendar; see `phoenix-closed-market-rules.md`                                                       |
| V5  | Daily stock history, permitted source  | **Open**                         | Phoenix's own history is short for some names; a licensed daily source is still needed for multi-year gaps                                                                               |
| V6  | No existing per-position session check | **Pass**                         | Phoenix's order form shows the closed state, the bounds and an estimated liquidation price, but not whether that price is inside the bounds, the closure length or past closures; see V6 |
| V8  | A closure and reopen, recorded         | **Pass**                         | 52 markets, 5 to 7 Dec 2026: no mark outside its band while closed; after the reopen `status` `active`, no band, radius 0; `isReopen` never seen true; see V8                            |
| —   | Browser CORS                           | **Pass**                         | `access-control-allow-origin: *` on GET and preflight; no proxy needed                                                                                                                   |

## V1: market parameters

`GET /v1/view/exchange/market/NVDA` (HTTP 200), relevant fields:

```json
{
  "symbol": "NVDA",
  "commodityMetadata": {
    "isReopen": false,
    "isAfterHours": true,
    "status": "afterHours",
    "afterHoursRadius": { "value": 6680, "decimals": 3, "ui": "6.680" },
    "lastKnownIndexPrice": { "value": 133660, "decimals": 3, "ui": "133.660" },
    "markPriceBand": { "min": { "ui": "126.980" }, "max": { "ui": "140.340" } },
    "executionPriceBand": { "min": { "ui": "126.980" }, "max": { "ui": "140.340" } }
  },
  "metadata": {
    "earningsDatesV2": [{ "date": "2027-02-24", "time": "amc" }],
    "assetClass": "equities",
    "calendar": { "id": "us_equities_extended", "nextMarketTransitionUtc": "2026-12-07T01:00:00Z" }
  },
  "leverageTiers": [{ "maxLeverage": 20.0, "maxSizeBaseLots": 31975443 }, "..."],
  "riskFactors": {
    "maintenanceBps": 5000,
    "backstopBps": 2000,
    "highRiskBps": 1000,
    "cancelOrderBps": 7500
  }
}
```

- Radius / last index = 6.680 / 133.660 = 4.998%, which matches the documented 5% bound for 20x.
- Across all 52 equity markets: `maintenanceBps` is 5000 for every one; first-tier max leverage is
  20, 15, 10 or 5.
- `GET /v1/view/exchange/markets` returns all 115 markets. All parse with our schemas once
  `baseLotsDecimals` is allowed to be negative (it is for some crypto markets).
- **Bonus:** `metadata.earningsDatesV2` provides earnings dates per market, so no separate earnings
  source is needed for Phoenix-listed names.

## V2: candles

`GET /v1/candles/{symbol}?timeframe=1h&startTime=<ms>&endTime=<ms>` (HTTP 200) returns bars with
`time, open, high, low, close, markOpen, markHigh, markLow, markClose, volume, volumeQuote,
tradeCount`. A 10-day hourly request returned 240 bars, including weekend hours.

Real history depth (first bar with `tradeCount > 0`, daily timeframe). Before that date the API pads
with flat zero-volume bars, which must be excluded:

| Market                | First traded day | Approx. weekends |
| --------------------- | ---------------- | ---------------- |
| NVDA, AAPL            | 2026-06-10       | 25               |
| TSLA, GOOGL           | 2026-06-17       | 24               |
| MSFT, AMZN, META, AMD | 2026-06-23       | 23               |
| SPY, QQQ              | 2026-09-09       | 12               |

## V3: trader state

Checked on 6 Dec 2026 against Phoenix's published OpenAPI spec
(`docs.phoenix.trade/openapi/phoenix-public-api.json`) and the live API, using the Solana system
program address `11111111111111111111111111111111`, which is not a wallet:

- `GET /v1/view/trader/{pubkey}` returns `TraderView`, whose `positions[]` carry `symbol`,
  `positionSize` (signed, base units), `entryPrice` and `liquidationPrice` (`-1` when no boundary
  can be computed). For an address without a Phoenix account it answers **HTTP 404**
  `{"error":"Trader not found"}`; Preflyt reports "no Phoenix account".
- `GET /v1/trader/state/{authority}` answers 200 for the same address. The spec types its margin
  values as strings, but the live response returns `{value, decimals, ui}` objects, and an account
  with no positions has no `margin.positions`. Preflyt therefore uses `/v1/view/trader` and accepts
  both decimal formats.
- **Real position rows (6 Dec 2026):** a trading account was found through the signers of recent
  public NVDA fills (`GET /v1/trades/NVDA/fills`, then Solana's `getTransaction`). Its address was
  used only in memory and is not recorded anywhere. Observed: `symbol` is the plain market symbol
  (`NVDA`, no `-PERP`); every numeric field, including `positionSize`, `entryPrice` and
  `liquidationPrice`, is a `{value, decimals, ui}` object; `positionSize` is signed (negative for
  short). Preflyt's client parsed all 96 of the account's positions; its NVDA position had
  `liquidationPrice` `-1`, which Preflyt shows as "no liquidation price" rather than modelling one.

## V7: every subaccount, from trader state

Checked on 6 Dec 2026 with three trading accounts found the same way as in V3 (signers of recent
public NVDA fills); their addresses were used only in memory and are not recorded.

- `GET /v1/view/trader/{pubkey}` answered **HTTP 404** for all three, while
  `GET /v1/trader/state/{authority}` answered 200 with 18 to 19 margin accounts each: subaccount 0
  (cross margin, 92 to 98 positions) and 17 to 18 isolated subaccounts with one position each. A
  wallet check built on `/v1/view/trader` would have reported "no Phoenix account" for them, so
  Preflyt now reads `/v1/trader/state` (trader PDA index 0 and 1).
- Each subaccount's `margin` carries `effectiveCollateral`, `maintenanceMargin`, `riskState` and,
  per symbol, `positionValue`, `maintenanceMargin` and `liquidationPrice` (`{value, decimals, ui}`
  objects). Empty subaccounts carry neither `margin` nor `positions`.
- Position rows give `basePositionLots` (signed); dividing by 10^`baseLotsDecimals` of the market
  matched Phoenix's `positionValue` at the current mark (e.g. 6 AAPL lots = 0.006 shares = $2.08).
  `entryPriceTicks` and `entryPriceUsd` give the market's dollars per tick ($0.01 on AAPL, AMZN,
  NVDA, SNDK and TSLA); stop triggers (`triggerPriceTicks`) are converted the same way. None of the
  three accounts had a stop set, so the stop conversion is checked only against the entry price.
- Preflyt's schema and mapping parsed all three accounts (110 to 115 positions each).
- Solflare Perps runs on Phoenix with isolated margin (solflare.com/perps), so its users' positions
  sit in isolated subaccounts.

## V4: rules

Confirmed in the docs and, where possible, in live data. Full table with sources:
`docs/phoenix-closed-market-rules.md`. **Consequence:** Preflyt's liquidation formula uses Phoenix's documented margin model
(maintenance = 50% of initial margin at tier max leverage), not a generic isolated-margin formula.

## V6: what Phoenix's own trading screen shows while closed

Checked on the Phoenix web app (ANT perp, 20x tier) on 6 Dec 2026 during the weekend closure, with
no position open. The screen shows:

- a banner: "Market closed. Oracle pricing uses internal market data", with the reopen time;
- **Bounds ±5.00%** in the market header, and the upper and lower bounds drawn on the chart;
- an **estimated liquidation price** in the order form and as a line on the chart.

It does not say whether a position's liquidation price lies inside the bounds (so it can be
liquidated while closed) or outside them (only at reopen), the leverage at which that changes, how
long the closure lasts across holidays, or how often past closures would have crossed. Those are
what Preflyt adds. Solflare and Phantom were not checked; Phantom's stock perps are not on Phoenix.

## V8: a closure and reopen, recorded

`pnpm record:phoenix` polled `GET /v1/view/exchange/markets` and `GET /v1/markets/stats/latest` for
all 52 equity markets from 2026-12-05T14:15Z to 2026-12-07T02:25Z: every 5 minutes, and every 15
seconds in the 20 minutes before the reopen. `pnpm study:reopen` measures the recording; the results
are in `docs/research/phoenix-weekend-reopen.md`.

- **While closed** (24,614 samples): `status` `afterHours`, `isAfterHours` true, `markPriceBand`
  and `afterHoursRadius` published; no mark outside its band. NVDA, SOXL and MSTR reached their bound.
- **Reopen:** at 01:00:01Z every market still reported `afterHours` with
  `nextMarketTransitionUtc` already moved to 2026-12-12T01:00:00Z; at 01:05:01Z every market
  reported `active`.
- **While open** (884 samples, 01:05Z to 02:25Z): `status` `active`, `isAfterHours` false, no
  `markPriceBand` or `lastKnownIndexPrice`, `afterHoursRadius` 0.000.
- **`isReopen`** was false in every sample.
- **Not seen:** the minutes between 01:00:01Z and 01:05:01Z. The recorder's faster polling is keyed
  to the next transition, which Phoenix moves forward at the reopen, so it stops at the reopen
  rather than continuing after it.

## Other findings

- **Rate limits:** ten markets polled with 20 parallel requests every 8 s returned HTTP 429.
  `GET /v1/markets/stats/latest` returns mark and oracle prices for all markets in one call; the
  recorder uses that.
- **Oracle during closure:** `oracle_price` in market stats is the internal impact-priced index while
  closed (NVDA 5 Dec: oracle 132.51, mark 132.62, last external 133.66).
- **SDK:** `@ellipsis-labs/rise` 0.13.0 exists. It is 14.6 MB unpacked and depends on `@solana/kit`,
  `xstate` and `zustand`. See `DECISIONS.md` D-003.
