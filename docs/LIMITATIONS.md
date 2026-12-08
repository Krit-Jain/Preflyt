# Limitations

Plain statements of what Preflyt does not do. Kept current at every gate.

- **Not advice, not a forecast.** Preflyt reports historical counts ("of the past N weekends, X
  crossed") and applies Phoenix's published rules. It never estimates a probability.
- **Read-only.** It places no trades, holds no keys and signs nothing.
- **Manual-entry liquidation is modelled.** It uses Phoenix's documented single-position formula.
  Equity perps on Phoenix are cross-margined, so a real account's liquidation price also depends on
  its other positions and funding. Enter a public address to use Phoenix's own live estimate
  instead. A scale order's partial fills count the unfilled orders with Phoenix's order-aware rule;
  a TWAP is checked at the average price entered, not slice by slice.
- **Fees and funding are excluded** from the modelled liquidation price. The form shows the opening
  fee at Phoenix's published maker and taker rates, which comes out of collateral.
- **Short Phoenix history.** Phoenix's stock perps began trading in June 2026, so each market has at
  most 26 measured closures (5 Dec 2026), and recent listings have few or none. Below 20, Preflyt
  shows "insufficient history".
- **Coarse sampling.** Past closures are measured from 5-minute index samples and hourly mark
  candles. A spike shorter than that, or in the first or last partial hour of a closure, can be
  missed.
- **Today's risk settings applied to the past.** Historical counts use each market's current maximum
  leverage and maintenance margin, which may have differed when a past closure happened.
- **Holidays only as far as Phoenix lists them.** Closures come from Phoenix's calendar, which on
  5 Dec 2026 listed holidays up to 25 Dec 2026. Later closures (such as New Year's Day 2027) show
  as ordinary weekends and are marked as beyond the listed holidays until Phoenix adds them.
- **Rules can change.** Bounds, leverage tiers and calendars are read from Phoenix; the recorded
  fixtures reflect 5 Dec 2026.
- **Phoenix's equity markets only.** Preflyt covers the markets Phoenix classifies as `equities` on
  its `us_equities_extended` calendar, which include ETFs and some companies that may not be publicly
  listed. No crypto, FX, commodity or pre-IPO perps (pre-IPO bands reset every four hours and follow
  different rules).
- **The account check is a model around Phoenix's figures.** It starts from Phoenix's live effective
  collateral and maintenance margin, moves every stock position to its worst closed-market bound at
  the same time, and scales each position's maintenance with its price. Positions with resting
  orders use Phoenix's order-aware margin rule. It does not reproduce funding or fees. Positions in markets
  without closed-market bounds (crypto, for example) are held at today's price.
- **Stop status read narrowly.** Phoenix does not document the values of a stop trigger's
  `status`. Every live stop on 8 Dec 2026 (40 across the exchange) was `active`; only those are
  counted, so a stop in any other state is never assumed to protect the position.

- **The replay is a historical simulation, not a forecast.** It applies each past closure's measured
  moves to today's positions. The worst mark of each position during a closure need not have
  coincided, so the closed-period result is an upper bound. Funding, fees and liquidation partial fills
  are not modelled. For a position with resting orders, margin at each price follows Phoenix's
  order-aware rule (`order-margin.ts`), which reproduces every liquidation price Phoenix reports in
  accounts with orders (`docs/research/margin-model-check.md`); the orders are assumed to stay as
  they are. The recorded Sunday scan's totals were computed before this, with order margin scaled
  with price. The high-risk threshold
  is read by the same rule as maintenance and backstop, which Phoenix's figures confirm; Phoenix does
  not report it per position. Fewer than 20 closures are flagged.
- **The weekend price model assumes the book holds still.** It shows where Phoenix's index is being
  pulled under its documented formula at the measured speed. Books change, and the mark used for
  liquidation is a median that leans on this index and the book; it is not modelled separately.
  Offline mode uses the 52 books captured with the 6 Dec snapshot, labelled `RECORDED`.

- **The exchange-wide scan is a snapshot of active traders.** It covers the accounts in Phoenix's
  trader index at the time of the scan, as Phoenix's API reports them. Positions held through
  market-maker liquidity outside trader accounts are not seen, so the totals are compared with
  Phoenix's published open interest rather than claimed to be complete. Accounts holding a market
  that no past closure priced in full are counted as not replayed.

- **History is short and uses today's rules.** Phoenix's own history starts in mid-2026, so each
  market has at most a few dozen closures, and the period may contain no crash, earnings shock of
  record size or long liquidity failure. That no past reopen move went past a given level is an
  observation over that period, not evidence that it cannot happen: the first weekend recorded live
  (5 to 7 Dec 2026) had a larger reopen jump than any of the 788 closures before it. Past closures are assessed with
  today's bounds and risk factors; Phoenix may have used different ones at the time.
- **The weekend-price scenario is not a tested forecast until the study says so.** The time constant
  was fitted on short steps between book readings. The 30 and 60 minute figures assume the book does
  not change; the card shows whether they have been tested against what happened next, and how well.
