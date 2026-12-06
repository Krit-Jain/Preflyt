# Fixtures

Every file here is data the app or tests can run on without a network connection. Each entry states
where it came from, when, and its provenance label:

- `LIVE`: fetched from Phoenix just now, with the fetch time.
- `RECORDED`: a saved Phoenix response, with its capture time.
- `MODELLED`: computed by Preflyt's formulas, with the assumptions shown.
- `HISTORICAL`: a count over past data, with source, range and sample size.
- `SYNTHETIC`: invented example data, never presented as real.

| Path                                                               | Label        | Source                                                                                                                                                                                                                                                                                          | Captured                                               |
| ------------------------------------------------------------------ | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `phoenix/2026-12-05/market-NVDA.json`                              | `RECORDED`   | `GET https://perp-api.phoenix.trade/v1/view/exchange/market/NVDA`                                                                                                                                                                                                                               | 2026-12-05, during the weekend closed period           |
| `phoenix/2026-12-05/mark-price-NVDA.json`                          | `RECORDED`   | `GET /v1/market/NVDA/mark-price`                                                                                                                                                                                                                                                                | 2026-12-05                                             |
| `phoenix/2026-12-05/market-calendar-NVDA.json`                     | `RECORDED`   | `GET /v1/market/NVDA/market-calendar` (calendar `us_equities_extended`)                                                                                                                                                                                                                         | 2026-12-05                                             |
| `phoenix/2026-12-05/next-transition-NVDA.json`                     | `RECORDED`   | `GET /v1/market/NVDA/next-market-calendar-transition`                                                                                                                                                                                                                                           | 2026-12-05                                             |
| `phoenix/2026-12-05/candles-1h-NVDA.json`                          | `RECORDED`   | `GET /v1/candles/NVDA?timeframe=1h`, last 6 bars only                                                                                                                                                                                                                                           | 2026-12-05                                             |
| `phoenix/2026-12-05/markets-stats-latest.json`                     | `RECORDED`   | `GET /v1/markets/stats/latest` (all markets)                                                                                                                                                                                                                                                    | 2026-12-05                                             |
| `phoenix/2026-12-05/stats-history-5m-NVDA-reopen-2026-11-30.json`  | `RECORDED`   | `GET /v1/market/NVDA/stats?timeframe=5m` around the 30 Nov 01:00 UTC reopen                                                                                                                                                                                                                     | 2026-12-05                                             |
| `history/phoenix-closures/{SYMBOL}.json`                           | `HISTORICAL` | Every past closed period of each Phoenix equity and ETF perp (52 files), measured from `GET /v1/market/{SYMBOL}/stats?timeframe=5m` (index and mark) and `GET /v1/candles/{SYMBOL}?timeframe=1h` (mark range). Built by `pnpm build:closures`; each file lists its sources, method and coverage | 2026-12-05                                             |
| `phoenix/snapshot-2026-12-05/markets.json`                         | `RECORDED`   | `GET /v1/view/exchange/markets` (all 115 markets, 52 equities), for the web app's recorded mode                                                                                                                                                                                                 | 2026-12-05 20:59 UTC, during the weekend closed period |
| `phoenix/snapshot-2026-12-05/markets-stats-latest.json`            | `RECORDED`   | `GET /v1/markets/stats/latest`, fetched with the market list above                                                                                                                                                                                                                              | 2026-12-05 20:59 UTC                                   |
| `phoenix/synthetic/trader-state.json`                              | `SYNTHETIC`  | Invented trader state shaped like `GET /v1/trader/state/{authority}` as seen on real accounts (V7): a cross-margin subaccount and an isolated one, consistent with Phoenix's margin rules at the 5 Dec recorded marks; the app's offline example account                                        | 2026-12-06                                             |
| `reference/nyse-holidays.json`                                     | `RECORDED`   | NYSE holidays and early closes for 2026 and 2027 from nyse.com/markets/hours-calendars; compared with Phoenix's calendar in the rule check                                                                                                                                                      | 2026-12-06                                             |
| `phoenix/2026-12-06/orderbook-NVDA.json`, `stats-latest-NVDA.json` | `RECORDED`   | `GET /v1/view/orderbook/NVDA` and `GET /v1/market/NVDA/stats/latest` during the 6 Dec closure, for the order book client test                                                                                                                                                                   | 2026-12-06                                             |
| `reference/phoenix-impact-pricing.json`                            | `RECORDED`   | Phoenix's documented impact-pricing notional ($1 000) and default EMA time constant (1 h), from docs.phoenix.trade                                                                                                                                                                              | 2026-12-06                                             |
| `research/impact-pricing-study.json`                               | `MODELLED`   | Output of `pnpm study:impact`: the time constant fitted to a recording of all stock perp books and index prices, and forecast errors; the app reads its time constant                                                                                                                           | see the file's `recording` window                      |
| `positions/synthetic.json`                                         | `SYNTHETIC`  | Invented NVDA positions (long and short, 5x to 20x) for tests and the `pnpm verdict` demo                                                                                                                                                                                                       | 2026-12-05                                             |

## Closure dataset notes

- Coverage starts at each market's Phoenix listing (June 2026 at the earliest). Markets listed recently have
  few or no closures; the file still exists, so "no history" is visible rather than missing.
- The market list is Phoenix's own: every market whose `assetClass` is `equities`, which includes ETFs and
  some names Phoenix lists as equities that may not trade on a public exchange (for example SPCX, ANT).
- `marketAtRetrieval` records leverage and maintenance at retrieval time; past values may have differed.
- Mark ranges come from hourly candles that lie fully inside the closed period, so the first and last
  partial hour are not covered.

## Rules

- Responses are stored exactly as returned; trimmed files (such as the candle sample) say so above.
- No file may contain keys, private RPC URLs or third-party wallet addresses.
- Synthetic data lives under `positions/` or a `synthetic/` folder and is labelled `SYNTHETIC`; it is
  never presented as real.
- Files stay under about 1 MB. Larger recordings are split per market or sampled, and documented here.
