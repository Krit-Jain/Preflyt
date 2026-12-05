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
- **Short Phoenix history.** Phoenix's stock perps began trading in June 2026 (SPY and QQQ in
  September 2026), so Phoenix-observed weekends number about 12 to 25 per market. Below 20, Preflyt
  shows "insufficient history".
- **Rules can change.** Bounds, leverage tiers and calendars are read from Phoenix; the recorded
  fixtures reflect 5 Dec 2026.
- **Stock and ETF perps only.** No crypto, FX or pre-IPO perps (pre-IPO bands reset every four hours
  and follow different rules).
