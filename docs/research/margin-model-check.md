# Preflyt's margin model against Phoenix's own figures

> Numbers from `fixtures/research/exchange-scan.json` (field `agreement`), written by
> `pnpm scan:exchange` at 2026-12-06T20:58:18Z, slot 478 323 791. Totals only: no address or
> single account's figures are stored.

## Why

Preflyt's account stress and closure replay rest on one model of Phoenix's margin: an account's
equity moves with each position's PnL, its maintenance requirement scales with each position's
price, and it is liquidatable when equity falls below maintenance. Backstop and high-risk thresholds
are fixed fractions of initial margin. No real user tested the tool, so the model was tested against
Phoenix itself, on every active trader's real positions.

## Method

1. Every trader account in Phoenix's on-chain trader index (178 accounts, 122 owners) was read, and
   each owner's state fetched from `GET /v1/trader/state/{authority}`. 31 margin accounts held 240
   stock-perp positions.
2. **Liquidation price.** For each position, Preflyt solved for the price at which the account's
   equity meets its maintenance requirement with only that position moving:
   `P = mark + (maintenance − equity) / (signed size − positionMaintenance / mark)`, with the mark
   taken from Phoenix's own position value. This was compared with the liquidation price Phoenix
   reports for the position.
3. **Tier thresholds.** Phoenix's reported maintenance and backstop margin for each position were
   compared with the market's published `maintenanceBps` and `backstopBps` applied to the position's
   reported initial margin. One cent of difference is allowed for Phoenix's rounding.

## Results

| Check                                              | Compared | Within 0.1% | Worst error |
| -------------------------------------------------- | -------: | ----------: | ----------: |
| Liquidation price, accounts without resting orders |       68 |          68 |     0.0075% |
| Liquidation price, accounts with resting orders    |       44 |          36 |        199% |
| Maintenance margin = 5000 bps of initial margin    |      239 |         239 |          0% |
| Backstop margin = 2000 bps of initial margin       |      239 |         239 |          0% |

125 positions had no liquidation price from Phoenix and none from Preflyt; 3 had one from only one
side.

## What this shows

- Without resting orders, Preflyt reproduces Phoenix's liquidation prices to within 0.0075%: the
  model behind the stress test and the replay is Phoenix's.
- Phoenix's initial margin, and so its maintenance and backstop margin, **include the margin of
  resting orders**. This was found by the check: before it, 24 positions appeared not to fit the
  published bps. Preflyt counts that margin, as Phoenix does, but scales it with price like
  position margin; this is where its liquidation prices differ in accounts with orders.
- The backstop threshold is 2000 bps of initial margin, as Preflyt had assumed (UNVERIFIED U11).
  Phoenix does not report the high-risk margin per position; it is read by the same rule.

## Limits

One snapshot of one exchange on one day, with few accounts. It tests the margin arithmetic, not how
Phoenix's liquidation engine behaves when a position is actually liquidated.
