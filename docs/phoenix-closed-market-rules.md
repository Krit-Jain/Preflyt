# Phoenix closed-market rules

The rules Preflyt applies, each with its source and the date it was checked. Logic reads every
numeric value (bounds, leverage, margin factors, session times) from market data or fixtures; none
is hard-coded. If Phoenix changes a rule, this file and the fixtures change, not the engine.

Sources:

- **Docs**: Phoenix documentation, `https://docs.phoenix.trade` (full text at `/llms-full.txt`)
- **API**: Phoenix public REST API, `https://perp-api.phoenix.trade`. Raw responses are in
  `fixtures/phoenix/2026-12-05/`

| #   | Rule                                                                                                                                                                                                                                                                                           | Source                                                                                                             | Checked    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------- |
| R1  | Equity and ETF perps take external prices 24/5, **Sunday 20:00 ET to Friday 20:00 ET** (pre-market, regular, post-market and overnight sessions)                                                                                                                                               | Docs: _Index Price → Equity and ETF Perps_                                                                         | 2026-12-05 |
| R2  | Outside that window the index is set by **impact pricing**: Phoenix's own order book moves the last external price through an EMA (default time constant 1 hour)                                                                                                                               | Docs: _Impact Pricing_                                                                                             | 2026-12-05 |
| R3  | During internal pricing, prices are capped at **1 / max leverage** around the last known external price (20x → 5%, 10x → 10%, 5x → 20%). The matching engine rejects trades outside the band                                                                                                   | Docs: _Mark Price And Bounds → Price Bounds_; _Market Specs_                                                       | 2026-12-05 |
| R4  | The cap applies to the **mark price** used for margin and liquidation, not only to trades: `commodityMetadata.markPriceBand` and `executionPriceBand` are both published (NVDA on 5 Dec: 126.98 to 140.34 around 133.66)                                                                       | API: `GET /v1/view/exchange/market/NVDA`                                                                           | 2026-12-05 |
| R5  | At the end of a closed period the index **instantly snaps** to the new external price                                                                                                                                                                                                          | Docs: _Index Price → Transitions_                                                                                  | 2026-12-05 |
| R6  | Session windows and holidays come from Phoenix's own calendar (`us_equities_extended`): a weekly schedule in ET wall time plus `date_overrides` (e.g. 2026-11-26 Thanksgiving, 2026-12-25 Christmas, early closes)                                                                             | API: `GET /v1/market/{symbol}/market-calendar`; `nextMarketTransitionUtc` = `2026-12-07T01:00:00Z` (Sun 20:00 EST) | 2026-12-05 |
| R7  | Liquidation is based on **mark price**. An account is liquidatable when effective collateral < maintenance margin                                                                                                                                                                              | Docs: _Margin Math_; _Risk Tiers And Liquidation_                                                                  | 2026-12-05 |
| R8  | Initial margin = notional / **max leverage of the tier for that position size**. Maintenance margin = initial margin × `riskFactors.maintenanceBps` / 10 000 (5000 = 50% for every equity perp on 5 Dec)                                                                                       | Docs: _Leverage Tiers_; _Margin Math_; API market params                                                           | 2026-12-05 |
| R9  | Equity and ETF perps are **cross-margined**: a position's liquidation price depends on the whole account                                                                                                                                                                                       | Docs: _Market Specs_ (Margin column)                                                                               | 2026-12-05 |
| R10 | Pre-IPO perps use a different band that resets every 4 hours; FX uses a 1% band and a Sun 17:00 to Fri 17:00 ET window; commodities have their own CME-based calendar                                                                                                                          | Docs: _Index Price_; _Market Specs_                                                                                | 2026-12-05 |
| R11 | Take-profit and stop-loss orders **trigger on the mark price** (a long's stop fires when mark ≤ stop). During internal pricing, their market-order slippage and limit execution prices are **clamped to the price bounds**                                                                     | Docs: _Take Profit and Stop Loss_                                                                                  | 2026-12-06 |
| R12 | Phoenix publishes each market's next session change: `GET /v1/market/{symbol}/next-market-calendar-transition` returned `utcNextTransition` `2026-12-07T01:00:00Z`, `currentState` `afterHours`, `nextMarketState` `open` for NVDA and SPY, the same reopen Preflyt computes from the calendar | API, 2026-12-05 21:32Z                                                                                             | 2026-12-06 |

## Liquidation price used by Preflyt (manual entry)

Phoenix's documented single-position estimate (_Margin Math → Liquidation estimates_) is

```
C + U_other + q (P − P_entry) = M_other + f_maint · |q| · P / L
```

With no other positions (`U_other = M_other = 0`), collateral `C`, signed size `q`, tier max leverage
`L` and maintenance factor `f = maintenanceBps / 10 000`:

```
long  (q > 0):  P_liq = (P_entry − C / q)     / (1 − f / L)
short (q < 0):  P_liq = (P_entry + C / |q|)   / (1 + f / L)
```

If the position was opened at effective leverage `ℓ = notional / C`:

```
long:   P_liq = P_entry · (1 − 1/ℓ) / (1 − f/L)
short:  P_liq = P_entry · (1 + 1/ℓ) / (1 + f/L)
```

**Worked example (NVDA, L = 20, f = 0.5, bound b = 1/L = 5%).** A 10x long entered at the last
external price liquidates at `0.9 / 0.975 = 92.31%` of it, a 7.69% move. That is outside the 5% band,
so it cannot be liquidated during the closed period, only at the reopen snap. A 20x long liquidates at
`0.95 / 0.975 = 97.44%`, a 2.56% move, inside the band, so Phoenix's own book can liquidate it over the
weekend. The crossover is `1/ℓ = 1 − (1 − b)(1 − f/L)`, which is **13.56x for longs** and, from
`1/ℓ = (1 + b)(1 + f/L) − 1`, **13.11x for shorts**.

Phoenix has no standalone maintenance-margin rate: maintenance is a fraction of initial margin. See `docs/DECISIONS.md` D-004.
