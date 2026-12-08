<div align="center">

# Preflyt

### A liquidation price says _where_ a position breaks. Preflyt says _when_ it can.

**The off-hours risk check for stock perpetuals on [Phoenix](https://phoenix.trade), the onchain
perps exchange on Solana.**

[![Open the live app](https://img.shields.io/badge/Open_the_live_app-krit--jain.github.io%2FPreflyt-1c1a16?style=for-the-badge)](https://krit-jain.github.io/Preflyt/)

![Tests](https://img.shields.io/badge/tests-252_passing-2ea44f)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Solana](https://img.shields.io/badge/Solana-Phoenix_perps-9945ff)
![Read-only](https://img.shields.io/badge/read--only-no_keys%2C_no_signing-555)
![License](https://img.shields.io/badge/license-MIT-blue)

[Try it](#try-it-in-two-minutes) · [What we found](#what-we-found) · [How it works](#how-it-works) ·
[Why Solana](#why-this-needs-solana) · [Built this week](#built-this-week) ·
[Reproduce every number](#reproduce-every-number)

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

## Try it in two minutes

**Open [krit-jain.github.io/Preflyt](https://krit-jain.github.io/Preflyt/).** No install, no wallet.

1. **Pick a stock** (NVDA is a good start). The top strip shows the week: when the market is open,
   when it is closed, and when it reopens.
2. **Enter a position** the way an order form asks (long or short, entry, size, leverage), or switch
   to **From a wallet** and paste any public Solana address. No account? Use the invented example.
3. **Read the verdict:** _can be liquidated while closed_, _only at the reopen_, or _already
   liquidatable_, with the **crossover leverage** where that changes.
4. **Drag the price explorer** across the bounds to see where the position breaks.
5. **Scroll to past closures:** of NVDA's 26 past closures on Phoenix, how many would have reached
   this liquidation, and how the weekend we recorded live compares.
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

## What we found

Preflyt is built on measurements of Phoenix itself, not assumptions. Four results, each reproducible
with one command:

|     | Result                                                                                                                                                                                                                                                           | Evidence                                                                                                                |
| :-: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 🧱  | **Phoenix's bounds held, and they bind.** No reopen move went beyond the bounds in 788 past closures, and no mark left them in 24,614 samples of the weekend we recorded. NVDA, SOXL and MSTR hit their bound and stayed there.                                  | [closure study](docs/research/phoenix-closed-market-study.md), [weekend study](docs/research/phoenix-weekend-reopen.md) |
| 📈  | **The weekend price can lead you astray.** Over the 5–7 Dec weekend it rose in 47 of 52 markets and fell back at the reopen; Friday's price was nearer the reopen in 38 of 52.                                                                                   | [weekend study](docs/research/phoenix-weekend-reopen.md)                                                                |
| ⚡  | **The reopen jump was the biggest on record for 27 of 47 markets.** Median 1.58% against 0.36% over all past closures; KLAC and SOXL jumped further than any market ever had on Phoenix.                                                                         | [weekend study](docs/research/phoenix-weekend-reopen.md)                                                                |
| ✅  | **Preflyt's maths matches Phoenix's own numbers** on every active trader's account, checked on two days: liquidation prices within 0.1% on 68 of 68 and 81 of 81 positions without resting orders; maintenance and backstop margin on 239 of 239 and 261 of 261. | [margin model check](docs/research/margin-model-check.md)                                                               |

<p align="center">
  <img src="docs/assets/weekend-overshoot.svg" alt="Scatter of 52 markets: weekend move against reopen move; most reopened near Friday's price" width="760"><br/>
  <img src="docs/assets/reopen-jumps.svg" alt="Histogram: this weekend's reopen jumps against 788 past closures" width="760">
</p>

**Where the weekend price is heading.** While closed, Phoenix moves each stock's price toward a
target set by a $1,000 trade on its own order book. Preflyt measured that this happens about **twice
as fast as documented** (a 30-minute time constant, against a documented 60, on 49 markets; the
formula's moves correlate 0.97 with what happened) and tested its projection on data the fit never
saw:

<p align="center">
  <img src="docs/assets/scenario-test.svg" alt="Bars: scenario error against assuming no change at 15, 30 and 60 minutes" width="760">
</p>

**Checked against Phoenix on real accounts.** Preflyt found every active Phoenix trader through
Phoenix's on-chain trader index, on a closed Sunday and an open Tuesday, and compared its own margin maths with the figures Phoenix reports
for the same positions. Along the way it found something Phoenix's docs do not say: maintenance
margin includes the margin of **resting orders**.

<p align="center">
  <img src="docs/assets/margin-check.svg" alt="Bars: share of positions where Preflyt matches Phoenix within 0.1%" width="760">
</p>

Findings written up for Phoenix's team, each with how to reproduce it, are in
[`docs/research/phoenix-findings.md`](docs/research/phoenix-findings.md): SNDK's live bound (±10%) is
wider than documented (6.67%); the holiday calendar ends on 25 Dec 2026; the closed-market price moves
twice as fast as documented; maintenance includes resting orders; and the weekend price overshot the
reopen.

## What Preflyt does

| Feature                        | What you get                                                                                                                                                                                                                                         |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Verdict per position**       | _Exposed while closed_, _only at the reopen_, _continuously_ or _already liquidatable_, with a checklist (session, bounds, past closures, closure length, earnings, stop loss).                                                                      |
| **Crossover leverage**         | The one number above which a new position can be liquidated while closed. NVDA (20x tier, 5% bound): **13.56x long, 13.11x short**.                                                                                                                  |
| **Whole wallets**              | Every cross-margin account and isolated subaccount from a public address, stressed with every stock position at its worst bound at once, and **replayed over every past closure** through Phoenix's tiers (liquidatable, backstop, auto-deleverage). |
| **Past closures**              | Of the past N closures of that market, how many would have crossed your liquidation price, and whether while closed or at the reopen.                                                                                                                |
| **Weekend price pull**         | Where Phoenix's order book is pulling the price, a fixed-book scenario for 30 and 60 minutes (labelled, with its out-of-sample test beside it), and whether the pull reaches your liquidation price.                                                 |
| **All markets**                | Every stock perp's price inside its bounds, its live pull, and how often past reopens landed nearer Phoenix's weekend price than Friday's close (539 of 788).                                                                                        |
| **Across Phoenix**             | Every active trader's stock perps under the closed-market rules: how much can be liquidated while closed, how much only at the reopen, and how big a gap each needs. Totals only.                                                                    |
| **Phoenix rule check**         | Live bounds against the documented rule, and Phoenix's holiday calendar against NYSE's.                                                                                                                                                              |
| **Check it yourself**          | The accounts behind the numbers, confirmed live by a Solana node, a table of what comes from the chain and what from Phoenix's API, and the commands behind every number.                                                                            |
| **Provenance on every number** | Each figure carries one label: `LIVE`, `RECORDED`, `MODELLED`, `HISTORICAL` or `SYNTHETIC`.                                                                                                                                                          |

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

Phoenix sets maintenance margin as a fraction `f` of the initial margin at the tier's maximum
leverage `L`. For a single position with collateral `C` and size `q`:

```text
long:   P_liq = (P_entry − C/q) / (1 − f/L)
short:  P_liq = (P_entry + C/q) / (1 + f/L)
```

The position can be liquidated while the market is closed when the bound `P_ref × (1 ∓ b)` reaches
`P_liq`. For a cross-margined account, Preflyt solves for the price at which the whole account's
equity meets its maintenance requirement as one position moves; that is the formula checked against
Phoenix's own liquidation prices above.

## How we know the numbers are right

```mermaid
flowchart TB
    R[Phoenix docs] --> V{Checked against<br/>live API responses}
    V -->|matches| RULE[Rule used by the engine]
    V -->|differs| F[Finding for Phoenix,<br/>live value used]
    RULE --> T[252 tests with<br/>hand-worked values]
    RULE --> M[Model vs Phoenix's figures<br/>on every active account]
    RULE --> H[Replay against<br/>788 past closures]
    REC[Live recordings] --> O[Out-of-sample test<br/>of the weekend price]
    REC --> W[Recorded weekend<br/>and reopen]
```

- **252 tests** across the engine, adapters, app models and research scripts. Edge cases include the
  band edge for longs and shorts, DST changes, holidays, fewer than 20 past closures, and positions
  already past liquidation.
- **CI** runs lint, formatting, type checks and tests on every push, then deploys the app.
- **Provenance labels** on every number, and a visible switch to `RECORDED` if live data fails.
- **Honest limits** in [`LIMITATIONS.md`](docs/LIMITATIONS.md): history is short (Phoenix's stock
  perps began in mid-2026), cross-margin liquidation for a typed position is modelled, funding is not
  modelled, and past counts are observations, not forecasts.

## Built this week

Everything here was built during the hackathon, from an empty repository, in 90+ small commits.

```mermaid
flowchart LR
    D1["<b>Sat 5 Dec</b><br/>Phoenix API client<br/>Rules verified<br/>Engine + verdict<br/>788 past closures measured"]
    D2["<b>Sun 6 Dec</b><br/>Web app on GitHub Pages<br/>Wallet check + replay<br/>Order books recorded<br/>Exchange-wide scan"]
    D3["<b>Mon 7 Dec</b><br/>Review feedback answered<br/>Model checked against Phoenix<br/>Check it yourself on Solana<br/>Live weekend + reopen study"]
    D4["<b>Tue 8 Dec</b><br/>Trading-day scan<br/>Charts + docs<br/>Submission"]
    D1 --> D2 --> D3 --> D4
```

<details>
<summary><b>Day by day</b></summary>

**Saturday 5 December: foundations and the data.**
Strict TypeScript workspace, CI, and a typed, validated client for Phoenix's public API. Every
closed-market rule checked against Phoenix's docs and live responses before use. The engine: sessions
from Phoenix's calendar in New York time, Phoenix's margin model, closed-period exposure, crossover
leverage and the verdict, all tested by hand. A recorder started capturing every stock perp through
the weekend closure. From Phoenix's public price history, **every past closure of every stock perp
(788 across 47 markets)** was measured into an open dataset and a study.

**Sunday 6 December: the product.**
The web app, deployed to GitHub Pages by CI: verdict, price explorer, session strip, checklist and
past closures, with a share link. Reading wallets: every cross and isolated account, stop losses, and
a replay of each account over every past closure through Phoenix's liquidation tiers. The **All
markets** and **Phoenix rule check** views, and the first findings for Phoenix (SNDK's bound, the
holiday calendar). Order books recorded and Phoenix's weekend pricing measured. The **exchange-wide
scan** through Phoenix's on-chain trader index.

**Monday 7 December: proving it.**
A reviewer's six weaknesses, each answered with work rather than words:

| Weakness raised          | What we did                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Forecast not validated   | Relabelled as a scenario and tested out of sample on 12 hours of data (error 52%, 33%, 16% below "no change").     |
| Small history sample     | Caveats on every historical card, and a live-recorded weekend set against the history.                             |
| Approximate margin maths | Checked against Phoenix's own figures on every active account, on two days (68/68 and 81/81; 239/239 and 261/261). |
| Why Solana?              | The **Check it yourself** view, asking a Solana node directly.                                                     |
| No real users            | Real accounts used as the test set, instead of claims.                                                             |
| Too many features        | One message first: _where_ it breaks vs _when_ it can.                                                             |

Then the recorded weekend: bounds held, the weekend price overshot, and the reopen jump set records.

**Tuesday 8 December: the second scan, the charts and this README.**
The exchange scan repeated while the market was open: 145 traders, 262 positions, and the margin
model again matched Phoenix on every position without resting orders (81 of 81).

</details>

## Reproduce every number

Requirements: Node.js 20 or later and pnpm 9.

```bash
git clone https://github.com/Krit-Jain/Preflyt.git
cd Preflyt
pnpm install
pnpm dev             # the web app at http://localhost:5173
pnpm check           # lint, format, typecheck and all 252 tests, as CI runs them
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
