# Preflyt

**Before you hold a stock perp through the weekend, overnight or earnings, see when and how it can be
liquidated.**

Preflyt is a read-only risk check for stock and ETF perpetuals on [Phoenix](https://phoenix.trade),
the fully onchain perps exchange on Solana. It applies Phoenix's published closed-market rules to a
position and tells you whether it can be liquidated _during_ a closed period, or only at the
_reopen snap_, when you have no chance to exit first.

> **Status:** in active development for the Solana Foundation _Perps and Prediction Markets_
> hackathon (December 2026). The session, liquidation and exposure engine and the Phoenix data
> layer are complete and tested, and every past Phoenix closure of every equity perp is measured in an
> open dataset. The web app runs on live Phoenix data or fully offline. See [What is new](#what-is-new-in-this-hackathon).

---

## The problem

A stock perp trades 24/7, but the stock behind it does not. On Phoenix, equity perps follow external
prices from Sunday 20:00 to Friday 20:00 ET. Outside that window, on weekends and market holidays,
Phoenix prices them from its own order book, capped within a band around the last external price
(±5% for a 20x market). When external pricing resumes, the price **snaps instantly** to wherever the
real market opens.

So the same position carries two very different risks:

- if its liquidation price sits **inside** the band, Phoenix's own book can liquidate it over the
  weekend;
- if it sits **outside** the band, nothing can happen until the reopen, and then the price
  snaps to the real market at once.

Order forms show a liquidation price, but not which of these applies, when the next closed period
starts, or how long it lasts (79 hours over Christmas 2026).

### What Phoenix's own history shows

Preflyt measured every closed period of every Phoenix equity and ETF perp since listing: 788
closures across 47 markets, from Phoenix's public price history
([study](docs/research/phoenix-closed-market-study.md), data retrieved 5 Dec 2026):

- **The band held.** No reopen move went beyond the band.
- **Phoenix's internal price usually moved toward the reopen.** For reopen moves of 1% or more, the
  median share already priced in before reopen was 98%. Across all closures, the jump at reopen
  itself had a median of 0.36% and a largest of 3.71%.
- **Most crossings happen while the market is closed.** Across the leverage and side combinations
  tested (3x to 20x, long and short), 39 past crossings of liquidation happened _during_ the closure
  and 1 _only at reopen_: at a time when the underlying stock cannot be traded to hedge.

### What the first weekend recorded live showed

Preflyt recorded every stock perp through the 5 to 7 Dec 2026 closure and its reopen
([study](docs/research/phoenix-weekend-reopen.md)):

- **The bounds held, and bound.** None of 24,614 closed samples had a mark outside its band. NVDA,
  SOXL and MSTR reached their bound and stopped there.
- **The weekend price overshot.** It rose in 47 of 52 markets (median +1.75%) and fell back at the
  reopen. Friday's price was nearer the reopen than the weekend's last price in 38 of 52. The jump at
  the reopen had a median of 1.58%, above 90% of past closures'. In 27 of 47 markets it was the
  largest jump in the market's own history, and KLAC's and SOXL's were larger than any of the 788
  before them. History is short: one weekend can fall outside it.

## What it does

- **Verdict per position:** _exposed during the closed period_, _exposed at the reopen only_,
  _exposed continuously_ (external prices live), or _already liquidatable_, with a checklist that
  includes the position's stop loss against the bounds.
- **Whole accounts from a wallet address:** every cross-margin account and isolated subaccount read
  from Phoenix's trader state. Each account is stressed with every stock position at its worst
  bound at once, and **replayed over every past closure**: each closure's real moves applied to all
  positions together, through Phoenix's tiers (liquidatable, backstop takeover, ADL-eligible), while
  closed and at the reopen.
- **Where the weekend price is heading:** while closed, Phoenix moves each stock's price toward a
  target set by a $1,000 trade on its own public order book. Preflyt applies that documented formula
  to the live book, at the speed it measured over short steps (a 30-minute time constant, against 60
  documented), and shows the pull, a labelled fixed-book scenario for 30 and 60 minutes (not a
  forecast; its out-of-sample test is shown beside it), and whether the pull reaches the
  position's liquidation price.
- **All markets:** every stock perp's price inside its bounds, its live book pull, and how often past
  reopens landed nearer Phoenix's weekend price than Friday's close (539 of 788).
- **Across Phoenix:** every active trader's stock-perp positions, found through Phoenix's on-chain
  trader index and run through the same rules: how much can be liquidated while closed, how much
  only at the reopen and how big a gap each needs, and how many accounts past closures would have
  pushed below maintenance. Totals only; no address is kept. Rerun with `pnpm scan:exchange`.
- **Check it yourself:** the accounts behind the numbers, confirmed live by asking a Solana node
  who owns them, a plain list of what comes from the chain and what from Phoenix's API, and the
  commands that reproduce every number.
- **Phoenix rule check:** live bounds against the documented rule, and Phoenix's holiday calendar
  against NYSE's schedule.
- **Crossover leverage:** the single number above which a position can be liquidated while the
  market is closed. For NVDA (20x tier, 5% band) it is **13.56x for longs and 13.11x for shorts**.
- **Closure history:** of the past N closures of that market, how many would have crossed your
  liquidation price, and through which channel, from Phoenix's own price history.
- **Provenance on every number:** `LIVE`, `RECORDED`, `MODELLED`, `HISTORICAL` or `SYNTHETIC`.

It is not a trading tool. It holds no keys, signs nothing and gives no advice.

## Quick start

Requirements: Node.js 20 or later, and pnpm 9.

```bash
git clone https://github.com/Krit-Jain/Preflyt.git
cd Preflyt
pnpm install
pnpm dev            # the web app at http://localhost:5173
pnpm verdict        # command-line verdicts for five synthetic positions, fully offline
pnpm test           # unit tests
```

## Using the web app

1. Pick a Phoenix stock or ETF perp. The page shows whether the market is closed, the last
   real-market price, the closed-market bounds and when it next closes or reopens.
2. Enter a position the way an order form asks (side, entry price, position value, leverage), or
   paste a public Solana address to read its positions from Phoenix. Nothing is connected or signed.
   For an address, Preflyt reads every margin account, cross and isolated (Solflare Perps uses isolated
   margin), and checks each one as a whole: Phoenix's live risk state,
   collateral and maintenance, every stock position's verdict and stop loss, and what happens if all
   of them reach their worst closed-market bound at once. Phoenix's stops trigger on the bounded
   mark, so a stop beyond the bounds cannot fire until the reopen. No account? Try the invented
   example (labelled SYNTHETIC), which also works offline.
3. Read the verdict: whether the position can be liquidated while the market is closed or only at
   the reopen, its liquidation price, and the leverage at which that changes. A short checklist
   (session, bounds, past closures, closure length, earnings) links to the section behind each
   line, and the leverage slider marks where a new position's liquidation enters the bounds.
4. Drag the price explorer across the closed-market bounds to see the position's equity against
   its maintenance requirement at any price, and where it breaks.
5. See how many of that market's past closures on Phoenix would have reached the same liquidation
   distance, by channel, and the upcoming closures including holidays.
6. Copy a link to the check. The position travels in the link's `#` fragment, which browsers never
   send to a server.

Two more views: **All markets** shows where every stock perp's price sits inside its closed-market
bounds, and how often past reopens landed nearer Phoenix's weekend price than the last real price;
**Phoenix rule check** compares Phoenix's live bounds with its documented rule and its holiday
calendar with NYSE's (see [`docs/research/phoenix-findings.md`](docs/research/phoenix-findings.md)).
`?view=markets` and `?view=rules` open them directly.

Choosing a row in the leverage table applies that leverage. `?theme=day` or `?theme=night` sets the
theme (otherwise the system setting is used and the choice is remembered).

## Offline and demo mode

Open the web app with `?data=recorded` (or press **Recorded**) to use it without a network
connection; if live data fails to load, the app switches to the recording and says so. The CLI
and tests always run offline. The data comes from Phoenix API responses
recorded on 5 Dec 2026, during a real closed period (`fixtures/phoenix/2026-12-05/` and, for all 52
markets, `fixtures/phoenix/snapshot-2026-12-05/`), plus clearly
labelled synthetic positions (`fixtures/positions/synthetic.json`). See
[`fixtures/README.md`](fixtures/README.md) for each file's source.

To record Phoenix's session state live across a closed period and its reopen:

```bash
pnpm record:phoenix     # polls public endpoints; stops 90 min after the next reopen
```

## How it works

```mermaid
flowchart LR
  subgraph Phoenix["Phoenix public API (read-only)"]
    M[Market params<br/>leverage tiers, margin, live band]
    C[Market calendar<br/>sessions, holidays]
    K[Candles and stats]
    T[Trader view<br/>positions by public address]
  end

  subgraph Adapters["packages/adapters"]
    H[Typed HTTP client<br/>zod-validated, retry and backoff]
    X[Mapper to engine inputs<br/>records where each value came from]
  end

  subgraph Engine["packages/engine (pure, no network)"]
    S[session<br/>regime and closed periods in ET]
    L[liquidation<br/>Phoenix margin model]
    E[exposure<br/>band vs liquidation, crossover]
    V[verdict]
  end

  F[(Recorded fixtures<br/>and closure dataset)]

  M & C & K & T --> H --> X
  F --> X
  X --> S & L
  S & L --> E --> V
  V --> W[apps/web<br/>React: verdict, history,<br/>timeline, share link]
  V --> O[CLI]
```

- **`packages/engine`**: pure TypeScript with no network or UI code. All arithmetic uses
  `decimal.js`; all session logic runs in `America/New_York` via Luxon.
- **`packages/adapters`**: the only network layer. It calls Phoenix's documented public REST
  endpoints and validates every response. Phoenix's Rise SDK is not used for these reads; see
  [D-003](docs/DECISIONS.md).
- **Rules are data.** Bounds, leverage tiers, margin factors and calendars come from Phoenix's API
  or recorded fixtures, never constants in code.

The rules Preflyt applies, each with its source, are in
[`docs/phoenix-closed-market-rules.md`](docs/phoenix-closed-market-rules.md).

### The core formula

Phoenix sets maintenance margin as a fraction `f` of initial margin at the tier's max leverage `L`.
For a single position with collateral `C` and size `q`:

```
long:   P_liq = (P_entry − C/q) / (1 − f/L)
short:  P_liq = (P_entry + C/q) / (1 + f/L)
```

A position is exposed during the closed period when the band edge `P_ref × (1 ∓ b)` reaches `P_liq`.

## What is new in this hackathon

Everything in this repository was built during the hackathon (December 2026):

- the session engine on Phoenix's calendar, the liquidation model, the exposure classification and
  the crossover leverage;
- the typed Phoenix API client and the closed-period recorder;
- the closure dataset (`pnpm build:closures`) and the closed-market study (`pnpm study:closures`),
  both reproducible from Phoenix's public API;
- the verification of Phoenix's closed-market rules against its docs and live API
  ([`docs/verification-results.md`](docs/verification-results.md)).

Third-party open-source libraries used: decimal.js, Luxon, zod; dev tooling: TypeScript, Vitest,
ESLint, Prettier, tsx.

## Limitations

Preflyt reports rules and historical counts, not forecasts. Equity perps on Phoenix are
cross-margined, so a modelled liquidation price assumes the position stands alone. Full list:
[`docs/LIMITATIONS.md`](docs/LIMITATIONS.md).

## Tests

```bash
pnpm test        # Vitest: engine, adapters and scripts
pnpm check       # lint, format, typecheck and tests (as run in CI)
```

The engine tests include both 2026 DST changes, Thanksgiving, the Black Friday early close,
Juneteenth, the 79-hour Christmas closure, band-edge cases for longs and shorts, and positions
already past their liquidation price. Expected values are worked out by hand in the test files.

## Documentation

| Document                                                                                       | Contents                                                     |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| [`docs/phoenix-closed-market-rules.md`](docs/phoenix-closed-market-rules.md)                   | The Phoenix rules applied, with sources                      |
| [`docs/verification-results.md`](docs/verification-results.md)                                 | API and docs verification, with requests and responses       |
| [`docs/research/phoenix-closed-market-study.md`](docs/research/phoenix-closed-market-study.md) | Every past Phoenix equity closure, measured                  |
| [`docs/research/phoenix-impact-pricing.md`](docs/research/phoenix-impact-pricing.md)           | How Phoenix's closed-market price follows its book, measured |
| [`docs/research/phoenix-weekend-reopen.md`](docs/research/phoenix-weekend-reopen.md)           | A recorded weekend and its reopen, measured                  |
| [`docs/research/phoenix-findings.md`](docs/research/phoenix-findings.md)                       | Where Phoenix's live data and docs differ                    |
| [`fixtures/README.md`](fixtures/README.md)                                                     | Every data file, its source and its label                    |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                                                       | Architecture and dependency decisions                        |
| [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md)                                                   | What Preflyt does not do                                     |
| [`docs/UNVERIFIED.md`](docs/UNVERIFIED.md)                                                     | Open questions and how they will be checked                  |

## License

[MIT](LICENSE) © 2026 Krit Jain
