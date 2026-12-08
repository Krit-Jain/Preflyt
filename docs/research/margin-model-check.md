# Preflyt's margin model against Phoenix's own figures

> Numbers from two runs of `pnpm scan:exchange` (field `agreement`):
> `fixtures/research/exchange-scan.json` at 2026-12-06T20:58:18Z (Sunday, market closed), slot
> 478 323 791, and `fixtures/research/exchange-scan-trading-day.json` at 2026-12-08T08:13:43Z
> (Tuesday, market open), slot 478 919 124. Totals only: no address or single account's figures are
> stored.

## Why

Preflyt's account stress and closure replay rest on one model of Phoenix's margin: an account's
equity moves with each position's PnL, its maintenance requirement scales with each position's
price, and it is liquidatable when equity falls below maintenance. Backstop and high-risk thresholds
are fixed fractions of initial margin. No real user tested the tool, so the model was tested against
Phoenix itself, on every active trader's real positions.

## Method

1. Every trader account in Phoenix's on-chain trader index was read, and each owner's state fetched
   from `GET /v1/trader/state/{authority}`. On Sunday: 178 accounts, 122 owners, 31 margin accounts
   with 240 stock-perp positions. On Tuesday: 204 accounts, 146 owners, 48 margin accounts with 264
   positions.
2. **Liquidation price.** For each position, Preflyt solved for the price at which the account's
   equity meets its maintenance requirement with only that position moving:

   ```math
   P = P_{\text{mark}} + \frac{M - E}{q - M_{\text{pos}} / P_{\text{mark}}}
   ```

   where $E$ is the account's equity, $M$ its maintenance, $q$ the signed size and $M_{\text{pos}}$
   the position's maintenance, with the mark taken from Phoenix's own position value. This was compared with the liquidation price Phoenix
   reports for the position.

3. **Liquidation price with resting orders (Tuesday only).** For positions in accounts with
   resting orders, the price was solved again under Phoenix's order-aware rule
   (`packages/engine/src/order-margin.ts`, decision D-022): the market's initial margin is
   recomputed at each price from the position, the account's active resting orders in that market
   and the market's leverage tiers, and the price is found by bisection. The rest of the account
   keeps its reported maintenance. Where this gives no price but Phoenix does, it counts as wrong.
4. **Tier thresholds.** Phoenix's reported maintenance and backstop margin for each position were
   compared with the market's published `maintenanceBps` and `backstopBps` applied to the position's
   reported initial margin. One cent of difference is allowed for Phoenix's rounding.

## Results

| Check                                              | Sunday: within 0.1% | Worst error | Tuesday: within 0.1% | Worst error |
| -------------------------------------------------- | ------------------: | ----------: | -------------------: | ----------: |
| Liquidation price, accounts without resting orders |            68 of 68 |     0.0075% |             83 of 83 |      0.026% |
| With resting orders: margin scaled with price      |            36 of 44 |        199% |             41 of 51 |         48% |
| With resting orders: Phoenix's order-aware rule    |        not measured |             |             55 of 55 |      0.026% |
| Maintenance margin = 5000 bps of initial margin    |          239 of 239 |          0% |           263 of 263 |          0% |
| Backstop margin = 2000 bps of initial margin       |          239 of 239 |          0% |           263 of 263 |          0% |

On Sunday 125 positions had no liquidation price from Phoenix and none from Preflyt, and 3 had one
from only one side; on Tuesday, 126 and 4 under the price-scaled model. The order-aware rule compares 55 positions
against 51 because it also gives a price for the 4 where only Phoenix had one. Many accounts hold positions on both days, so the two
scans are not independent samples; they show the agreement holds as positions, prices and the
market session change.

## What this shows

- Without resting orders, Preflyt reproduces Phoenix's liquidation prices to within 0.03% on both
  days, while the market was closed and while it was open: the model behind the stress test and the
  replay is Phoenix's.
- Phoenix's initial margin, and so its maintenance and backstop margin, **include the margin of
  resting orders**. This was found by the check: before it, 24 positions appeared not to fit the
  published bps.
- **With resting orders, Phoenix's order-aware rule reproduces every liquidation price** (55 of 55,
  worst 0.026%). Scaling the reported order margin with price, the earlier model, matched 41 of 51:
  an order changes the margin non-linearly, and the loss of an order the price would fill through
  counts once the price passes it. Phoenix's reported prices reserve that loss for every resting
  order, not only those crossing the mark when read, which is narrower than the helper in Phoenix's
  SDK ([finding 8](phoenix-findings.md)).
- The backstop threshold is 2000 bps of initial margin, as Preflyt had assumed (UNVERIFIED U11).
  Phoenix does not report the high-risk margin per position; it is read by the same rule.

## Limits

Two snapshots of one exchange, with few accounts; the order-aware rule was measured on one. It tests the margin arithmetic, not how
Phoenix's liquidation engine behaves when a position is actually liquidated.
