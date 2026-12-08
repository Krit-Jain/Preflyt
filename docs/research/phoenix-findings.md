# Findings for Phoenix: closed-market rules against live data

Checked 5 to 8 December 2026 against Phoenix's public API, its documentation, its TypeScript SDK
and the NYSE schedule. Each finding gives the evidence and how to reproduce it. Preflyt shows the
first two live in its **Phoenix rule check** view.

These are inconsistencies between Phoenix's documents, its SDK and its live data, found while
building a read-only tool. None of them is a security issue, and no test of Phoenix's security
was attempted.

| #   | Finding                                                                                            | Where                  | Who it affects                                         | Suggested fix                                   |
| --- | -------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------ | ----------------------------------------------- |
| 1   | SNDK's closed-market bound is ±10%, documented as 6.67%                                            | Docs vs live API       | Traders reading the docs to gauge weekend risk         | Update the docs, or the bound                   |
| 2   | The holiday calendar ends on 25 Dec 2026                                                           | Calendar API           | Anyone planning around New Year's Day 2027 and later   | Publish the 2027 NYSE holidays                  |
| 3   | The trader view answers 404 for live trading accounts                                              | API                    | Integrators                                            | Serve it, or document the trader-state endpoint |
| 4   | The published API spec differs from live responses                                                 | OpenAPI spec vs API    | Integrators validating responses                       | Regenerate the spec                             |
| 5   | The closed-market price moves about twice as fast as documented                                    | Docs vs live behaviour | Traders estimating how fast a weekend price can travel | Document the configured time constant           |
| 6   | Maintenance margin includes resting orders' margin                                                 | Docs                   | Traders with resting orders                            | Say so in the margin docs                       |
| 7   | On the first weekend recorded live, the weekend price overshot the reopen                          | Behaviour              | Traders reading the weekend price as a forecast        | None needed; worth stating in the docs          |
| 8   | Reported liquidation prices count every resting order; the SDK helper only those crossing the mark | SDK vs API             | Integrators estimating liquidation with the SDK        | Align the helper with the program's rule        |

## 1. SNDK's closed-market bound is ±10%, not the documented 6.67%

- **Docs:** _Market Specs_ lists `SNDK | 15x | 6.67% | Cross`
  (docs.phoenix.trade/phoenix/real-world-assets/market-specs.md).
- **Live:** `GET /v1/view/exchange/markets` on 5 and 6 Dec gives SNDK `leverageTiers[0].maxLeverage`
  15 but `afterHoursRadius` 9.83 around `lastKnownIndexPrice` 98.38, a ±9.99% bound (88.55 to
  108.21). Every other equity market's radius equals its last price / max leverage, rounded down to
  the tick.
- **Effect seen:** during the 5 Dec closure SNDK's mark reached 105.54, **7.28% above** the last
  external price, beyond the documented 6.67%. A trader using the documentation would read a
  short's liquidation price between those levels as reachable only at the reopen.
- **Reproduce:** compare `afterHoursRadius / lastKnownIndexPrice` with `1 / maxLeverage` for each
  market while closed.

## 2. The holiday calendar ends on 25 December 2026

- **Phoenix:** `us_equities_extended` (`GET /v1/market/{symbol}/market-calendar` and
  phoenixcdn.trade/calendars/us_equities_extended.json, same content) has `date_overrides` up to
  2026-12-25.
- **NYSE:** closed on Fri 1 Jan, Mon 18 Jan, Mon 15 Feb and Fri 26 Mar 2027
  (nyse.com/markets/hours-calendars, read 6 Dec 2026).
- **Effect if unchanged:** those days would follow the weekly schedule, so equity perps would be in
  external-price sessions with no closed-market bounds while the exchange is shut. For 1 Jan the
  31 Dec evening session would also run as overnight trading instead of internal pricing (compare
  the 2026-11-25 override before Thanksgiving).
- Phoenix may add these dates before they arrive; Preflyt's check turns green when it does.

## 3. The trader view answers 404 for live trading accounts

- `GET /v1/view/trader/{pubkey}` returned HTTP 404 for three accounts with open positions, while
  `GET /v1/trader/state/{authority}` returned 200 with a cross-margin subaccount and 17 to 18 isolated
  subaccounts each. Tools that use the trader view to find positions report "no account" for them.

## 4. Published API spec and live responses differ

- The OpenAPI spec types numeric fields (e.g. `TraderPositionView.liquidationPrice`) as strings; the
  live API returns `{value, decimals, ui}` objects.
- The spec's examples use `NVDA-PERP`-style symbols; live responses use `NVDA`.

## 5. The closed-market price moves about twice as fast as documented

Phoenix documents a default 1-hour time constant for the EMA that moves a closed market's index
toward its order-book target. A twelve-hour recording of all 52 stock perps' order books with their
index prices from 6 Dec 2026 to the 7 Dec reopen fits the documented formula closely (correlation 0.97 between predicted
and observed moves over about 26 600 moves) but at a time constant of 30 minutes, and the same 30
minutes holds market by market (the middle half of 49 per-market fits lies between 30 and 31
minutes). The method and every number are in
`docs/research/phoenix-impact-pricing.md`, reproducible with `pnpm record:books` and
`pnpm study:impact`. If 30 minutes is the configured value, the docs could say so; it changes how
fast a closed-market price can reach a liquidation price.

## 6. Maintenance margin includes resting orders

Phoenix's maintenance margin for a position is 5000 bps of its initial margin **including the margin
of its resting orders** (`initialMargin` = `positionInitialMargin` + `limitOrderMargin`), and its
backstop margin is 2000 bps of the same. This held exactly on every stock-perp position of every
active trader at 20:58 UTC on 6 Dec 2026 (239 of 239; method in `docs/research/margin-model-check.md`). The docs
describe maintenance in terms of the position; a trader with resting orders has a higher maintenance
requirement, and so a nearer liquidation, than the position alone suggests.

## 7. On the first weekend recorded live, the weekend price overshot the reopen

A recording of all 52 stock perps from 5 Dec 2026 to after the 7 Dec reopen
(`docs/research/phoenix-weekend-reopen.md`, `pnpm study:reopen`):

- The weekend price rose in 47 of 52 markets (median +1.75% by mark) and fell back at the reopen.
  Friday's price was nearer to the first open price than the weekend's last price in 38 of 52.
- Measured as the closure study measures every past closure (index, 5 minutes after the reopen), the
  jump at the reopen had a median of 1.58%, against 0.36% over 788 past closures (90th percentile
  1.21%). In 27 of the 47 markets with a past closure it was the largest jump in the market's own
  history, and KLAC's (−3.79%) and SOXL's (−3.91%) were larger than any past jump of any market
  (3.71%). Of the 9 markets whose reopen
  move from Friday was at least 1%, the weekend price went further than the reopen in 7 (median
  share priced in 196%, against 98% over past closures).
- NVDA, SOXL and MSTR reached their closed-market bound and stayed there for a time. A short whose
  liquidation price lay inside NVDA's 5% bound could have been liquidated over this weekend, by a
  price set by Phoenix's book, while the stock reopened 1.8% above Friday.

The weekend price follows Phoenix's own book ([§5](#5-the-closed-market-price-moves-about-twice-as-fast-as-documented)),
which can lean one way for a whole weekend. Past closures alone understated how far it can lead the
reopen astray.

## 8. Reported liquidation prices reserve every resting order's fill loss

Phoenix's TypeScript SDK (`@ellipsis-labs/rise` 0.13.0, `aggregateLimitOrderStateFromOrders`)
reserves fill-loss margin only for orders that already cross the current mark ("only orders that
could cross at that mark reserve fill-loss margin"). The liquidation prices Phoenix's API reports
reserve it for every resting order once the price passes the order's limit.

- **Example (invented, from the engine's tests):** a short of 10 at a $100 mark with $100 of
  equity, 10x leverage and one resting ask of 5 at $102. With the SDK's rule the liquidation price
  is $102.33; with the ask's fill loss counted once the price passes $102, it is $102.26. On real
  accounts the gap was larger, up to tens of percent where an order sat far from the mark.
- **Across the exchange:** with every order counted, Preflyt reproduces all 55 liquidation prices of
  positions in accounts with resting orders, worst 0.026%
  ([margin model check](margin-model-check.md)).
- **Why it matters:** an integrator who uses the SDK helper to estimate a liquidation price will
  place it further away than Phoenix does for any trader with a resting order that the move would
  fill. Either the API or the helper could be aligned with the program's rule.

## 9. What held exactly

- Every sample through the 5 Dec closure and the 5 to 7 Dec weekend (24,614 across 52 markets), each
  equity market's mark stayed inside its published `markPriceBand`.
- Once a market reopened, Phoenix published no mark band and a closed-market radius of zero: the
  bounds apply only while the market is closed.
- `GET /v1/market/{symbol}/next-market-calendar-transition` gave the reopen as 2026-12-07T01:00:00Z,
  the same time Preflyt computes from the calendar.
- The 24 Dec 2026 early close (13:00 ET) and 25 Dec closure are in the calendar, matching NYSE.
