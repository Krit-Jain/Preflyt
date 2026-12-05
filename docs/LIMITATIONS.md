# Limitations

Plain statements of what Preflyt does not do. Kept current at every gate.

- **Not advice, not a forecast.** Preflyt reports historical counts ("of the past N weekends, X
  crossed") and applies Phoenix's published rules. It never estimates a probability.
- **Read-only.** It places no trades, holds no keys and signs nothing.
- **Manual-entry liquidation is modelled.** It uses Phoenix's documented single-position formula.
  Equity perps on Phoenix are cross-margined, so a real account's liquidation price also depends on
  its other positions, funding and resting orders. Enter a public address to use Phoenix's own live
  estimate instead.
- **Fees and funding are excluded** from the modelled liquidation price unless stated otherwise.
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
  the same time, and scales each position's maintenance with its price. It does not reproduce
  Phoenix's discounting of unrealised profit, funding, fees or resting orders. Positions in markets
  without closed-market bounds (crypto, for example) are held at today's price.
- **One account per address.** The wallet check reads `GET /v1/view/trader/{address}`, which reports
  one trader account. Whether isolated-margin subaccounts appear there has not been confirmed.
