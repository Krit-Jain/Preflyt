# Preflyt

**Before you hold a stock perp through the weekend, overnight or earnings, see when and how it can be
liquidated.**

Preflyt is a read-only risk check for stock and ETF perpetuals on [Phoenix](https://phoenix.trade),
the fully onchain perps exchange on Solana. It applies Phoenix's published closed-market rules to a
position and tells you whether it can be liquidated _during_ a closed period, or only at the
_reopen snap_, when you have no chance to exit first.

> **Status:** in active development for the Solana Foundation _Perps and Prediction Markets_
> hackathon (December 2026). The session, liquidation and exposure engine and the Phoenix data
> layer are complete and tested. Historical gap analysis and the web interface are in progress. See [What is new](#what-is-new-in-this-hackathon).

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
- if it sits **outside** the band, nothing can happen until the reopen, and then the whole gap
  arrives at once.

Order forms show a liquidation price, but not which of these applies, when the next closed period
starts, or how long it lasts (79 hours over Christmas 2026).

## What it does

- **Verdict per position:** _exposed during the closed period_, _exposed at the reopen only_,
  _exposed continuously_ (external prices live), or _already liquidatable_.
- **Session timeline** from Phoenix's own calendar, including holidays, early closes and DST.
- **Liquidation price** modelled from Phoenix's documented margin rules. Reading it live for a
  public address is in progress.
- **Crossover leverage:** the single number above which a position can be liquidated while the
  market is closed. For NVDA (20x tier, 5% band) it is **13.56x for longs and 13.11x for shorts**.
- **Historical gaps** _(in progress)_: of the past N weekends, how many would have crossed your
  liquidation price, from Phoenix's own price history.
- **Provenance on every number:** `LIVE`, `RECORDED`, `MODELLED`, `HISTORICAL` or `SYNTHETIC`.

It is not a trading tool. It holds no keys, signs nothing and gives no advice.

## Quick start

Requirements: Node.js 20 or later, and pnpm 9.

```bash
git clone https://github.com/Krit-Jain/Preflyt.git
cd Preflyt
pnpm install
pnpm verdict        # verdicts for five synthetic positions, fully offline
pnpm test           # unit tests
```

## Offline and demo mode

Everything above runs without a network connection. The data comes from Phoenix API responses
recorded on 5 Dec 2026, during a real closed period (`fixtures/phoenix/2026-12-05/`), plus clearly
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
    T[Trader state<br/>by public address]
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

  F[(Recorded fixtures)]

  M & C & K & T --> H --> X
  F --> X
  X --> S & L
  S & L --> E --> V
  V --> O[CLI today · web report next]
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

| Document                                                                     | Contents                                               |
| ---------------------------------------------------------------------------- | ------------------------------------------------------ |
| [`docs/phoenix-closed-market-rules.md`](docs/phoenix-closed-market-rules.md) | The Phoenix rules applied, with sources                |
| [`docs/verification-results.md`](docs/verification-results.md)               | API and docs verification, with requests and responses |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                                     | Architecture and dependency decisions                  |
| [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md)                                 | What Preflyt does not do                               |
| [`docs/UNVERIFIED.md`](docs/UNVERIFIED.md)                                   | Open questions and how they will be checked            |

## License

[MIT](LICENSE) © 2026 Krit Jain
