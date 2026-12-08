<div align="center">

# Preflyt

### A liquidation price says _where_ a position breaks. Preflyt says _when_ it can.

**The off-hours risk check for stock perpetuals on [Phoenix](https://phoenix.trade), the onchain
perps exchange on Solana.**

[![Open the live app](https://img.shields.io/badge/Open_the_live_app-krit--jain.github.io%2FPreflyt-1c1a16?style=for-the-badge)](https://krit-jain.github.io/Preflyt/)

![Tests](https://img.shields.io/badge/tests-294_passing-2ea44f)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Solana](https://img.shields.io/badge/Solana-Phoenix_perps-9945ff)
![Read-only](https://img.shields.io/badge/read--only-no_keys%2C_no_signing-555)
![License](https://img.shields.io/badge/license-MIT-blue)

[Try it](#try-it-in-two-minutes) · [What the data shows](#what-the-data-shows) ·
[How it works](#how-it-works) · [Other venues](#how-other-venues-handle-closed-markets) ·
[For developers](#for-developers) · [Reproduce every number](#reproduce-every-number)

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/check-night.png">
  <img alt="Preflyt checking a 10x NVDA long during a weekend closure: it can be liquidated only at the reopen" src="docs/assets/screens/check-day.png" width="900">
</picture>

</div>

---

## In one minute

Phoenix lets you trade **Apple, NVIDIA, Tesla and 49 other stocks as perpetual futures, 24/7.** The
stock markets behind them are not open 24/7. They close every evening, every weekend and on holidays.

While a stock's market is closed, Phoenix keeps trading its perp but **holds the price inside fixed
bounds** (for example ±5% around Friday's close), priced from Phoenix's own order book. When the
market reopens, the price **jumps at once** to wherever the real stock opens.

So the same position can face two very different risks:

| Your liquidation price is… | What can happen                                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **inside** the bounds      | You can be liquidated **during** the weekend, by a price set by Phoenix's order book, not the stock.       |
| **outside** the bounds     | Nothing can happen until the reopen, and then the price can **jump straight past** your liquidation price. |

An order form shows a liquidation price. It does not say which of these applies, when the next
closure starts, how long it lasts (79 hours over Christmas 2026), or how past weekends went.
**Preflyt does, for any position or wallet, in plain words, with every number labelled by where it
came from.**

> [!NOTE]
> Preflyt is **read-only**. It holds no keys, connects no wallet, signs nothing and gives no advice.
> It applies Phoenix's published rules and Phoenix's own history; it never estimates a probability.

### Who it is for

- **Traders** holding a Phoenix stock perp into a night, a weekend, a holiday or an earnings date:
  check one position or a whole wallet before the close.
- **Phoenix and other venues:** a check of the published closed-market rules against live data,
  with [findings](docs/research/phoenix-findings.md) a venue can act on, and an
  exchange-wide view of how much is exposed at each reopen.
- **Developers and researchers:** a tested TypeScript model of Phoenix's margin and session rules,
  a typed client for its public API, and an open dataset of every past stock-perp closure.
  See [For developers](#for-developers).

## Try it in two minutes

**Open [krit-jain.github.io/Preflyt](https://krit-jain.github.io/Preflyt/).** No install, no wallet.

1. **Pick a stock** (NVDA is a good start). The top strip shows the week: when the market is open,
   when it is closed, and when it reopens.
2. **Enter a position** the way Phoenix's order form asks: a market, limit, scale or TWAP order,
   long or short, with size and leverage. Or switch to **From a wallet** and paste any public Solana
   address. No account? Use the invented example.
3. **Read the verdict:** _can be liquidated while closed_, _only at the reopen_, or _already
   liquidatable_, with the **crossover leverage** where that changes.
4. **Drag the price explorer** across the bounds to see where the position breaks.
5. **Scroll to past closures:** of NVDA's 26 past closures on Phoenix, how many would have reached
   this liquidation, and how the live-recorded weekend compares.
6. Open **All markets**, **Phoenix rule check** and **Check it yourself** in the tabs at the top.

> [!TIP]
> Press **Recorded** (or add `?data=recorded`) to use the app fully offline on data recorded during a
> real weekend closure. If live data ever fails, the app switches to the recording and says so.

<table>
<tr>
<td width="50%"><img src="docs/assets/screens/markets.png" alt="All markets view: every Phoenix stock perp inside its closed-market bounds"><br/><sub><b>All markets.</b> Every stock perp's weekend price inside its bounds, its order-book pull, and how past reopens landed.</sub></td>
<td width="50%"><img src="docs/assets/screens/verify.png" alt="Check it yourself view: ask a Solana node who owns Phoenix's accounts"><br/><sub><b>Check it yourself.</b> Your browser asks a Solana node, not Phoenix, whether Phoenix's accounts are what its API says.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/assets/screens/rules.png" alt="Phoenix rule check: SNDK's live bound differs from the docs; holidays missing from the calendar"><br/><sub><b>Phoenix rule check.</b> Live bounds against the documented rule, and Phoenix's holiday calendar against NYSE's.</sub></td>
<td width="50%"><img src="docs/assets/screens/check-night.png" alt="The check in the night theme"><br/><sub><b>Day and night themes,</b> and a share link that keeps the position in the URL fragment (never sent to a server).</sub></td>
</tr>
</table>

## The problem, as a timeline

```mermaid
gantt
    title A weekend for a Phoenix stock perp (times in New York)
    dateFormat YYYY-MM-DD HH:mm
    axisFormat %a %H:%M
    section Price source
    Real-market prices                      :done, a1, 2026-12-04 12:00, 8h
    Closed - Phoenix's own book, inside the bounds :crit, a2, 2026-12-04 20:00, 48h
    Real-market prices again                :done, a3, 2026-12-06 20:00, 12h
    section What can liquidate you
    Any price move                          :a4, 2026-12-04 12:00, 8h
    Only a move inside the bounds           :crit, a5, 2026-12-04 20:00, 48h
    The reopen jump                         :milestone, m1, 2026-12-06 20:00, 0d
```

```mermaid
flowchart LR
    P([Your position]) --> Q{Is the market<br/>closed now or next?}
    Q -->|open, prices live| C[Exposed continuously:<br/>an ordinary liquidation price]
    Q -->|closed| B{Liquidation price<br/>inside the bounds?}
    B -->|already past it| A[Already liquidatable]
    B -->|inside| D[Can be liquidated<br/><b>while closed</b>]
    B -->|outside| R[Only at the <b>reopen</b>:<br/>a gap of X% is needed]
    D & R --> H[Of the past N closures,<br/>how many would have crossed]
```

## What the data shows

Preflyt is built on measurements of Phoenix itself, not assumptions. Four results, each reproducible
with one command:

|     | Result                                                                                                                                                                                                                                                                                                                       | Evidence                                                                                                                |
| :-: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 🧱  | **Phoenix's bounds held, and they bind.** No reopen move went beyond the bounds in 788 past closures, and no mark left them in 24,614 samples of the recorded weekend. NVDA, SOXL and MSTR hit their bound and stayed there.                                                                                                 | [closure study](docs/research/phoenix-closed-market-study.md), [weekend study](docs/research/phoenix-weekend-reopen.md) |
| 📈  | **The weekend price can lead you astray.** Over the 5–7 Dec weekend it rose in 47 of 52 markets and fell back at the reopen; Friday's price was nearer the reopen in 38 of 52.                                                                                                                                               | [weekend study](docs/research/phoenix-weekend-reopen.md)                                                                |
| ⚡  | **The reopen jump was the biggest on record for 27 of 47 markets.** Median 1.58% against 0.36% over all past closures; KLAC and SOXL jumped further than any market ever had on Phoenix.                                                                                                                                     | [weekend study](docs/research/phoenix-weekend-reopen.md)                                                                |
| ✅  | **Preflyt's maths matches Phoenix's own numbers** on every active trader's account, checked on two days: liquidation prices within 0.1% on 68 of 68 and 83 of 83 positions without resting orders, and on 55 of 55 with them under Phoenix's order-aware rule; maintenance and backstop margin on 239 of 239 and 263 of 263. | [margin model check](docs/research/margin-model-check.md)                                                               |

<p align="center">
  <img src="docs/assets/weekend-overshoot.svg" alt="Scatter of 52 markets: weekend move against reopen move; most reopened near Friday's price" width="760"><br/>
  <img src="docs/assets/reopen-jumps.svg" alt="Histogram: this weekend's reopen jumps against 788 past closures" width="760">
</p>

**Where the weekend price is heading.** While closed, Phoenix moves each stock's price toward a
target set by a \$1,000 trade on its own order book. Preflyt measured that this happens about **twice
as fast as documented** (a 30-minute time constant, against a documented 60, on 49 markets; the
formula's moves correlate 0.97 with what happened) and tested its projection on data the fit never
saw:

<p align="center">
  <img src="docs/assets/scenario-test.svg" alt="Bars: scenario error against assuming no change at 15, 30 and 60 minutes" width="760">
</p>

**Checked against Phoenix on real accounts.** Preflyt found every active Phoenix trader through
Phoenix's on-chain trader index, on a closed Sunday and an open Tuesday, and compared its own margin maths with the figures Phoenix reports
for the same positions. Along the way it found something Phoenix's docs do not say: maintenance
margin includes the margin of **resting orders**. With Phoenix's order-aware rule in the engine,
Preflyt reproduces every liquidation price on both kinds of account.

<p align="center">
  <img src="docs/assets/margin-check.svg" alt="Bars: share of positions where Preflyt matches Phoenix within 0.1%" width="760">
</p>

Findings written up for Phoenix's team, each with how to reproduce it, are in
[`docs/research/phoenix-findings.md`](docs/research/phoenix-findings.md): SNDK's live bound (±10%) is
wider than documented (6.67%); the holiday calendar ends on 25 Dec 2026; the closed-market price moves
twice as fast as documented; maintenance includes resting orders; reported liquidation prices count
resting orders more widely than Phoenix's SDK helper; and the weekend price overshot the reopen.

## What Preflyt does

| Feature                        | What you get                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Verdict per position**       | _Exposed while closed_, _only at the reopen_, _continuously_ or _already liquidatable_, with a checklist (session, bounds, past closures, closure length, earnings, stop loss).                                                                                                                                                                               |
| **Every order type**           | Market, Limit, Scale and TWAP, as on Phoenix's order form. A scale order is laid out with Phoenix's own ladder rule (identical to its SDK on 2,000 random ladders) and shows the liquidation price after each partial fill, with the unfilled orders still counted as Phoenix counts them. A TWAP shows how much of its run falls while the market is closed. |
| **Crossover leverage**         | The one number above which a new position can be liquidated while closed. NVDA (20x tier, 5% bound): **13.56x long, 13.11x short**.                                                                                                                                                                                                                           |
| **Whole wallets**              | Every cross-margin account and isolated subaccount from a public address, stressed with every stock position at its worst bound at once, and **replayed over every past closure** through Phoenix's tiers (liquidatable, backstop, auto-deleverage).                                                                                                          |
| **Past closures**              | Of the past N closures of that market, how many would have crossed your liquidation price, and whether while closed or at the reopen.                                                                                                                                                                                                                         |
| **Weekend price pull**         | Where Phoenix's order book is pulling the price, a fixed-book scenario for 30 and 60 minutes (labelled, with its out-of-sample test beside it), and whether the pull reaches your liquidation price.                                                                                                                                                          |
| **All markets**                | Every stock perp's price inside its bounds, its live pull, and how often past reopens landed nearer Phoenix's weekend price than Friday's close (539 of 788).                                                                                                                                                                                                 |
| **Across Phoenix**             | Every active trader's stock perps under the closed-market rules: how much can be liquidated while closed, how much only at the reopen, and how big a gap each needs. Totals only.                                                                                                                                                                             |
| **Phoenix rule check**         | Live bounds against the documented rule, and Phoenix's holiday calendar against NYSE's.                                                                                                                                                                                                                                                                       |
| **Check it yourself**          | The accounts behind the numbers, confirmed live by a Solana node, a table of what comes from the chain and what from Phoenix's API, and the commands behind every number.                                                                                                                                                                                     |
| **Provenance on every number** | Each figure carries one label: `LIVE`, `RECORDED`, `MODELLED`, `HISTORICAL` or `SYNTHETIC`.                                                                                                                                                                                                                                                                   |

## Why this needs Solana

On a centralised exchange, other traders' positions are private: nobody outside could count how much
is exposed at a reopen, or test a margin model against real accounts. **On Phoenix, every trader
account is a public Solana account**, listed in an on-chain index. That is what made two parts of
Preflyt possible:

- the **exchange-wide scan**, which reads Phoenix's trader index from chain state, decodes every
  active trader, and runs each one through Preflyt's model;
- the **margin model check**, which compares Preflyt's maths with Phoenix's own figures on those
  same accounts.

Anyone can repeat both, and the **Check it yourself** view lets a judge confirm, from the browser,
that the accounts Phoenix's API names are really owned by Phoenix's program on Solana.

Preflyt itself is **off-chain on purpose**: a risk check only reads, so it needs no program, no wallet
connection and no signing.

## How other venues handle closed markets

Every venue that lists a stock perp has to decide what its price does while the stock's market is
closed. The choice decides when a position can be liquidated.

| Venue                             | While the stock's market is closed                                    | Liquidation while closed?                |
| --------------------------------- | --------------------------------------------------------------------- | ---------------------------------------- |
| **Phoenix**                       | Trades on, priced from its own book, **held inside a published band** | Only if the liquidation price is in band |
| **Hyperliquid HIP-3 (trade.xyz)** | Trades on, priced from its own book, smoothed, **no band**            | Yes, wherever the book goes              |
| **Ostium**                        | **Halts**; the price waits for the reopen                             | No; the whole gap lands at the reopen    |
| **CME equity index futures**      | Trades overnight inside **±7% limits** and a 3.5% circuit breaker     | Up to the limit                          |

Phoenix's band is what makes the question answerable before the close: given a liquidation price,
the band says whether it can be reached while closed or only at the reopen. No venue in the survey
shows a trader that split. The comparison, with sources and the research on weekend gaps, is in
[`docs/research/landscape.md`](docs/research/landscape.md).

## How it works

```mermaid
flowchart LR
  subgraph Chain["Solana (public chain state)"]
    PG[Phoenix program]
    GTI[Trader index accounts]
    MA[Market accounts]
  end

  subgraph API["Phoenix public API (read-only)"]
    MK[Markets: leverage tiers,<br/>margin, live bounds, calendar]
    PH[Price history, stats,<br/>order books]
    TS[Trader state by address]
  end

  subgraph Adapters["packages/adapters · the only network layer"]
    HC[Typed clients<br/>zod-validated, retry + backoff]
    MAP[Mappers to engine inputs<br/>with provenance]
  end

  subgraph Engine["packages/engine · pure, no network"]
    SE[Sessions in New York time]
    LQ[Phoenix margin model]
    EX[Exposure + crossover]
    RP[Replay over past closures]
    VD[Verdict]
  end

  subgraph Research["scripts · reproducible studies"]
    RC[Recorders: sessions, books]
    ST[Closure, impact and<br/>reopen studies]
    SC[Exchange-wide scan]
  end

  FX[(fixtures: recorded responses,<br/>closure dataset, study outputs)]

  MK & PH & TS --> HC --> MAP --> SE & LQ
  GTI --> SC
  SE & LQ --> EX --> VD
  LQ --> RP
  RC --> ST --> FX
  SC --> FX
  FX --> MAP
  VD & RP --> WEB[apps/web · React<br/>GitHub Pages]
  PG & GTI & MA -.->|Check it yourself| WEB
```

```mermaid
sequenceDiagram
    autonumber
    participant U as You
    participant W as Preflyt (in your browser)
    participant P as Phoenix API
    participant S as Solana node
    U->>W: Pick NVDA, enter a 10x long (or paste an address)
    W->>P: Market rules, live bounds, calendar, trader state
    P-->>W: JSON (validated before use)
    W->>W: Engine: session → liquidation → bounds → verdict
    W->>W: Replay the position over every past closure
    W-->>U: "Can be liquidated only at the reopen", labelled numbers
    U->>W: Check it yourself → Ask Solana now
    W->>S: getMultipleAccounts(program, trader index, market)
    S-->>W: Owner and size of each account
    W-->>U: ✓ owned by Phoenix's program, at slot N
```

**Design rules the code follows:**

- **The engine is pure.** No network, no UI; every rule is tested with hand-worked expected values.
- **Money is exact.** Prices and margins use `decimal.js`; floats only for display.
- **Time is New York time.** Sessions run in `America/New_York` via Luxon and are tested across both
  2026 daylight-saving changes, Thanksgiving, the Black Friday early close and the 79-hour Christmas
  closure.
- **Rules are data.** Bounds, leverage tiers, margin factors and calendars come from Phoenix's API or
  recorded fixtures, never constants in code.
- **Nothing is invented.** Every Phoenix rule Preflyt relies on was checked against the docs and live
  responses ([`verification-results.md`](docs/verification-results.md)); open questions are logged in
  [`UNVERIFIED.md`](docs/UNVERIFIED.md) until resolved.

### The core formula

**One position.** Phoenix sets maintenance margin as a fraction $f$ of the initial margin at the
tier's maximum leverage $L$. For a position of size $q$ entered at $P_{\text{entry}}$ with
collateral $C$, the liquidation price is

```math
P_{\text{liq}}^{\text{long}} = \frac{P_{\text{entry}} - C/q}{1 - f/L}
\qquad\qquad
P_{\text{liq}}^{\text{short}} = \frac{P_{\text{entry}} + C/q}{1 + f/L}
```

While the market is closed the mark is held inside the band around the last real price
$P_{\text{ref}}$, with bound $b$:

```math
P_{\text{ref}}\,(1 - b) \;\le\; P_{\text{mark}} \;\le\; P_{\text{ref}}\,(1 + b)
```

so a long can be liquidated while closed only if $P_{\text{liq}} \ge P_{\text{ref}}(1 - b)$, and a
short only if $P_{\text{liq}} \le P_{\text{ref}}(1 + b)$. Otherwise it can be liquidated only at the
reopen, by a gap of at least $\lvert P_{\text{liq}} / P_{\text{ref}} - 1 \rvert$.

**A whole account, with resting orders.** For a cross-margined account, Preflyt moves one market's
price $P$ and recomputes that market's initial margin the way Phoenix does, with the account's
resting orders in it aggregated:

```math
\operatorname{IM}(P) \;=\; \frac{P\,\lvert q\rvert}{L(\lvert q\rvert)}
\;+\; \max\!\big(\Delta_{\text{bid}}(P),\, \Delta_{\text{ask}}(P)\big)
\;+\; \max\!\big(\ell_{\text{bid}}(P),\, \ell_{\text{ask}}(P)\big)
```

Each side's increase is the extra margin if all its orders filled, scaled by the tier's
limit-order risk factor $\lambda$. For bids of total size $B$ (counted when $B + q - \lvert q\rvert > 0$):

```math
\Delta_{\text{bid}}(P) \;=\; \lambda(x)\,\max\!\left(\frac{P\,x}{L(x)} - \frac{P\,\lvert q\rvert}{L(\lvert q\rvert)},\; 0\right),
\qquad x = \lvert q + B\rvert
```

and the same for asks of size $A$ with $x = \lvert q - A\rvert$. The fill loss reserves what an
order would lose if the price passed through it, with $\hat p_{\text{bid}}$ the highest bid and
$\check p_{\text{ask}}$ the lowest ask:

```math
\ell_{\text{bid}}(P) = \bar B\,\max\!\big(\hat p_{\text{bid}} - P,\; 0\big),
\qquad
\ell_{\text{ask}}(P) = \bar A\,\max\!\big(P - \check p_{\text{ask}},\; 0\big)
```

where $\bar B$ and $\bar A$ include reduce-only orders on the side that closes the position, capped
at its size. With $E$ the account's equity now and $M_{\text{other}}$ the maintenance of its other
positions, the account is liquidatable at $P$ when

```math
E + q\,(P - P_{\text{mark}}) \;<\; M_{\text{other}} + f \cdot \operatorname{IM}(P)
```

$L(x)$ and $\lambda(x)$ are interpolated between leverage tiers, and positive unrealised profit
counts in full on every stock perp. $\operatorname{IM}(P)$ is not linear in $P$, so the
liquidation price is found by bisection, as Phoenix's own SDK does
([`order-margin.ts`](packages/engine/src/order-margin.ts)). With no resting orders the condition
reduces to the closed form above; with them it reproduces every liquidation price Phoenix
reported (55 of 55).

## How the numbers are checked

```mermaid
flowchart TB
    R[Phoenix docs] --> V{Checked against<br/>live API responses}
    V -->|matches| RULE[Rule used by the engine]
    V -->|differs| F[Finding for Phoenix,<br/>live value used]
    RULE --> T[294 tests with<br/>hand-worked values]
    RULE --> M[Model vs Phoenix's figures<br/>on every active account]
    RULE --> H[Replay against<br/>788 past closures]
    REC[Live recordings] --> O[Out-of-sample test<br/>of the weekend price]
    REC --> W[Recorded weekend<br/>and reopen]
```

- **294 tests** across the engine, adapters, app models and research scripts. Edge cases include the
  band edge for longs and shorts, DST changes, holidays, fewer than 20 past closures, and positions
  already past liquidation.
- **CI** runs lint, formatting, type checks and tests on every push, then deploys the app.
- **Provenance labels** on every number, and a visible switch to `RECORDED` if live data fails.
- **Honest limits** in [`LIMITATIONS.md`](docs/LIMITATIONS.md): history is short (Phoenix's stock
  perps began in mid-2026), cross-margin liquidation for a typed position is modelled, funding is not
  modelled, and past counts are observations, not forecasts.

## For developers

Preflyt is split so that its parts can be used on their own. Everything is MIT-licensed TypeScript
in strict mode.

| If you want to…                                         | Use                                                                                                                                                                                            |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compute closed periods from a venue calendar            | [`packages/engine/src/session.ts`](packages/engine/src/session.ts): sessions in New York time, tested across DST, early closes and holidays                                                    |
| Lay out a scale order exactly as Phoenix's form does    | [`packages/engine/src/scale-order.ts`](packages/engine/src/scale-order.ts): price and size distributions, tick snapping and merging, checked against Phoenix's SDK                             |
| Reproduce Phoenix's liquidation price, orders included  | [`packages/engine/src/order-margin.ts`](packages/engine/src/order-margin.ts): Phoenix's order-aware margin and its bisection search, ported from Phoenix's MIT-licensed SDK and tested by hand |
| Ask whether a position breaks while closed or at reopen | [`packages/engine/src/exposure.ts`](packages/engine/src/exposure.ts) and [`verdict.ts`](packages/engine/src/verdict.ts), including the crossover leverage                                      |
| Read Phoenix's public API safely                        | [`packages/adapters`](packages/adapters/src/phoenix): typed client, zod schemas matched to live responses, retry with backoff                                                                  |
| Study weekend gaps                                      | [`fixtures/history/phoenix-closures`](fixtures/history/phoenix-closures): every past Phoenix stock-perp closure, with its weekend move and reopen jump, labelled `HISTORICAL`                  |
| Repeat a study on new data                              | The recorders and studies in [`scripts/`](scripts), each producing a Markdown report from recorded data                                                                                        |

**Adding a market or a venue.** Market rules are data: bounds, tiers, margin factors and calendars
are read from Phoenix's API or from fixtures, never written into the logic. A new Phoenix market
needs no code. Another venue needs an adapter that maps its API onto the engine's inputs
(`MarketRiskParams`, `SessionCalendar`); the engine does not change.

**Contributing.** Run `pnpm check` before a pull request; CI runs the same command. New logic comes
with tests whose expected values are worked out by hand in a comment. A number shown in the app must
carry one of the five provenance labels.

## Reproduce every number

Requirements: Node.js 20 or later and pnpm 9.

```bash
git clone https://github.com/Krit-Jain/Preflyt.git
cd Preflyt
pnpm install
pnpm dev             # the web app at http://localhost:5173
pnpm check           # lint, format, typecheck and all 294 tests, as CI runs them
```

| Command                                                                       | What it produces                                                                                                                   |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm verdict`                                                                | Command-line verdicts for five synthetic positions, fully offline                                                                  |
| `pnpm build:closures && pnpm study:closures`                                  | The dataset of every past closure, and [the closure study](docs/research/phoenix-closed-market-study.md)                           |
| `pnpm record:phoenix`                                                         | A live recording of every stock perp's session state through a closure and its reopen                                              |
| `pnpm study:reopen --recording <dir>`                                         | [The weekend and reopen study](docs/research/phoenix-weekend-reopen.md)                                                            |
| `pnpm record:books --until <time>` then `pnpm study:impact --recording <dir>` | [The weekend-price study](docs/research/phoenix-impact-pricing.md)                                                                 |
| `pnpm scan:exchange`                                                          | Every active trader under the closed-market rules, plus [the margin model check](docs/research/margin-model-check.md); totals only |
| `pnpm readme:charts`                                                          | The charts in this README, from the study outputs                                                                                  |

<details>
<summary><b>Repository layout</b></summary>

```text
packages/
  engine/      pure domain logic: sessions, liquidation, exposure, replay, verdict
  adapters/    Phoenix API and Solana RPC clients, zod schemas, mappers
apps/
  web/         React app (Vite), its models, and the exchange scan
scripts/       recorders, studies and report generators (each with tests)
fixtures/      recorded Phoenix responses, the closure dataset, study outputs
docs/          rules, verification, decisions, limitations, research
```

</details>

## Documentation

| Document                                                                                                   | Contents                                                                           |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [Findings for Phoenix](docs/research/phoenix-findings.md)                                                  | Where Phoenix's live data and docs differ, with how to reproduce each              |
| [Closed-market study](docs/research/phoenix-closed-market-study.md)                                        | Every past Phoenix stock-perp closure, measured                                    |
| [Weekend and reopen study](docs/research/phoenix-weekend-reopen.md)                                        | The 5–7 Dec weekend, recorded live                                                 |
| [Impact pricing study](docs/research/phoenix-impact-pricing.md)                                            | How the weekend price follows the order book, and the scenario test                |
| [Margin model check](docs/research/margin-model-check.md)                                                  | Preflyt's maths against Phoenix's figures on every active account                  |
| [Closed-market rules](docs/phoenix-closed-market-rules.md)                                                 | The Phoenix rules Preflyt applies, with sources                                    |
| [Verification results](docs/verification-results.md)                                                       | Every API and docs check, with requests and responses                              |
| [Decisions](docs/DECISIONS.md) · [Limitations](docs/LIMITATIONS.md) · [Open questions](docs/UNVERIFIED.md) | Why things are built this way, what Preflyt does not do, what is still unconfirmed |
| [Fixtures](fixtures/README.md)                                                                             | Every data file, its source and its label                                          |

Built with TypeScript, React, Vite, decimal.js, Luxon and zod; tested with Vitest. Phoenix's Rise SDK
is used only to decode the on-chain trader index in the exchange scan.

## License

[MIT](LICENSE) © 2026 Krit Jain. Not financial advice.
