# How other venues price a stock perp while its market is closed

A stock perpetual trades around the clock, but the stock it tracks does not. Every
venue has to decide what the mark price does between the close and the reopen, and
that decision sets when a position can be liquidated. This note compares the
approaches, how traditional futures solve the same problem, what the literature says
about weekend and overnight gaps, and where Preflyt fits.

Sources are linked inline. Where a claim comes only from a secondary source (a guide,
a news piece or a search snippet), it says so.

## 1. Four designs

| Venue                             | Market closed: what the mark does                                                                                                                                                                                    | Can a position be liquidated while closed?                                      | Source                                                                                                                                                                                                                                  |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phoenix** (Solana)              | Follows Phoenix's own book and exchange price, but is held inside a fixed band around the last real price (`afterHoursRadius`, 1 ÷ max leverage for most markets). At the reopen it moves to the real price at once. | Yes, if the liquidation price is inside the band; otherwise only at the reopen. | [Phoenix docs](https://docs.phoenix.trade), live API, verified in [`phoenix-findings.md`](phoenix-findings.md)                                                                                                                          |
| **Hyperliquid HIP-3** (trade.xyz) | Switches to pricing from the venue's own order book, smoothed by a moving average (guides report 30 minutes; one report says 8 hours). No fixed band.                                                                | Yes, at any price the book reaches.                                             | [hyperliquidguide.com](https://hyperliquidguide.com/guides/trading/hyperliquid-stock-perps-weekend-gaps), [Messari](https://messari.io/report/weekend-trading-evidence-of-price-discovery-in-hyperliquid-s-weekend-markets) (secondary) |
| **Ostium** (Arbitrum)             | Trading halts; the oracle price stays at the last close.                                                                                                                                                             | No; the whole gap lands at the reopen.                                          | [Messari equity perps report](https://messari.io/report/equity-perpetuals-landscape-report) (secondary)                                                                                                                                 |
| **edgeX**                         | Publishes a separate stock-perp rule set for market hours.                                                                                                                                                           | See the venue's docs.                                                           | [edgeX docs](https://edgex-1.gitbook.io/edgeX-documentation/trading/stock-perpetual)                                                                                                                                                    |

The designs sit on a line:

- **Ostium** gives the trader certainty about _when_ (only at the reopen) and none about _how much_.
- **Hyperliquid** trades the weekend move as it happens. Price discovery is real, but so is liquidation on a thin weekend book; trade.xyz drew [criticism after weekend liquidations](https://hyperliquidguide.com/guides/trading/hyperliquid-stock-perps-weekend-gaps) (secondary).
- **Phoenix** sits between them: a weekend market, capped by a published band.

Phoenix's band makes the outcome _computable_: given a liquidation price, the band
says whether liquidation can happen in the closed period or only at the reopen.
That computation is what Preflyt does.

## 2. The traditional-futures analogue

CME's US equity index futures also trade overnight while the stocks are closed.
Since October 2020 they have used [±7% overnight price limits plus a 3.5% dynamic
circuit breaker](https://cmegroup.com/education/articles-and-reports/understanding-price-limits-and-circuit-breakers.html):
the contract may trade _at_ the limit but not beyond it until the cash market opens
([price-limit guide](https://cmegroup.com/content/cmegroup/en/trading/equity-index/price-limit-guide.html)).
The limits do not apply to every product the same way; check the guide for a
specific contract.

Phoenix's closed-market band works the same way: a cap on how far the price can
move before the underlying market reopens. CME's limit is a fixed share of the index
level; Phoenix's is 1 ÷ max leverage, so it is tied to the margin the market requires.

## 3. How centralised exchanges build a mark price

[Binance's mark price](https://www.binance.com/en/support/faq/360033525071) is the
median of three prices: the index adjusted for funding, the index plus a moving
average of the basis, and the last traded price. The median keeps a single
manipulated input from setting the mark.

Phoenix also blends three prices (adjusted spot, book and exchange perp; the live
`markPriceParameters` show equal weights of 100), but the on-chain code that
combines them is not public. Preflyt therefore does not reproduce Phoenix's mark
formula. It measures how the closed-market mark moved instead: in Phoenix's own
recordings, an exponential pull toward the book's impact price with τ ≈ 30 minutes
(r = 0.972) fits best ([`phoenix-impact-pricing.md`](phoenix-impact-pricing.md)).

## 4. What the literature says about gaps

- **Weekend returns are not ordinary days.** Fortune (Federal Reserve Bank of Boston,
  [1998](https://www.bostonfed.org/-/media/Documents/Workingpapers/PDF/wp98_6.pdf))
  models weekend stock returns with jumps: much of the weekend move arrives as a
  discontinuity rather than as steady drift. That is the case Phoenix's reopen snap
  handles.
- **Gaps are measured in many markets.** A 2025 study in the _Journal of Risk and
  Financial Management_ ([MDPI](https://mdpi.com/1911-8074/18/3/132)) measures
  weekend gaps on the DJIA, NASDAQ and DAX.
- **Perps lead the reopen.** Binance Research's
  ["Beyond the closing bell"](https://www.binance.com/research/analysis/beyond-the-closing-bell)
  reports that equity perps priced in most of an opening gap before the cash market
  opened. A working paper on [SSRN](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=7543402)
  reports a similar effect on weekend perp moves (numbers read from its abstract
  only). A public replication of 24/7 equity-perp price discovery is on
  [GitHub](https://github.com/grzresearch/Price-Discovery-in-24-7-Equity-Perpetuals).

**What this means for a liquidation check.** A gap is not a normal draw, and there
are only a few hundred weekends of history per stock. Preflyt therefore never fits a
distribution and never states a probability. It counts: _of the past N closures, X
would have crossed this liquidation price_. The count uses daily closes as a proxy
for Phoenix's snap, and says so; Phoenix's own recorded closures are shown
separately.

Preflyt's own recordings agree with the literature on direction:

- On the weekend of 5–7 Dec 2026, Phoenix's closed-market price moved the same way
  as the eventual reopen in most markets.
- The reopen still jumped, by a median of 1.58% against 0.36% in Phoenix's history.
- Details: [`phoenix-weekend-reopen.md`](phoenix-weekend-reopen.md).

## 5. Related public projects

Searched on GitHub and the web on 6 Dec 2026; descriptions are of the public repositories as read
that day.

- **[gapguard](https://github.com/alexcsl/gapguard)** checks a Phoenix wallet ahead of weekends,
  earnings and macro events, and shows the leverage that survived past events. Its weekend measure
  is the move within the closed window, with the band as a cap; it does not model the jump at the
  reopen separately.
- **[reins](https://github.com/edycutjong/reins)** is an order guard that refuses to place orders
  while a market is closed. It places real orders; it does not model the band or the reopen.
- **Phoenix's own SDK** computes a liquidation price, and a "projected" one that lets the account's
  resting orders fill first. It does not say whether the price can be reached while the market is
  closed.

What Preflyt adds to these: the split between the closed period and the reopen from the live band;
counts over every past Phoenix closure, with the reopen jump measured separately; a live-recorded
weekend set against that history; an exchange-wide scan; a check of Phoenix's margin maths against
every active account (including Phoenix's order-aware rule); and a check of Phoenix's published
rules against its live data.

## 6. Where Preflyt fits

| Question a trader has                                                    | Venue UIs (Phoenix, trade.xyz, Ostium) | Preflyt                                                                                            |
| ------------------------------------------------------------------------ | -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| What is my liquidation price now?                                        | Yes                                    | Yes, and checked against Phoenix's own figure on real accounts                                     |
| Can I be liquidated _while the market is closed_, or only at the reopen? | No                                     | Yes, from the live band                                                                            |
| How often did past gaps reach this price?                                | No                                     | Yes, as a count over past closures, labelled HISTORICAL                                            |
| What do my resting orders do to that price?                              | Implicit in the venue's number         | Yes: Phoenix's order-aware rule, reproduced in the engine                                          |
| Are the venue's published rules what the live system does?               | No                                     | Yes, a rule check against the live API (it found SNDK's band at ±10% against the documented 6.67%) |

No venue in this survey shows a trader the closed-period/reopen split before they hold a
position, and none publishes a check of its documented rules against its live data.
That gap is what Preflyt fills. It is read-only: it holds no keys and places no orders.
