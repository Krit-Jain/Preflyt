# Decisions

One entry per significant choice: what, why, and the alternatives considered.

## D-001 pnpm workspaces with internal TypeScript-source packages

- **What:** `packages/engine` and `packages/adapters` export their `src/index.ts` directly; there is
  no per-package build step.
- **Why:** Vite, Vitest and tsx all consume TypeScript natively. This removes build ordering and
  `dist` drift in a four-day project.
- **Alternatives:** project references with `tsc -b` (more config); a single package (loses the
  engine/adapters boundary that keeps the engine network-free).

## D-002 TypeScript pinned to 6.0

- **What:** `typescript ~6.0.3`.
- **Why:** typescript-eslint 8.74 supports `<6.1.0`. TypeScript 7 installed by default and produced
  unmet peer dependencies.
- **Alternatives:** TypeScript 7 without type-aware linting.

## D-003 Thin typed HTTP client, not the Rise SDK, for reads

- **What:** `packages/adapters` calls Phoenix's documented public REST endpoints with `fetch` and
  validates every response with zod.
- **Why:** Preflyt only performs public `GET`s. `@ellipsis-labs/rise` 0.13.0 is 14.6 MB and brings
  Solana transaction tooling, state machines and stores that a read-only browser app does not need.
  The endpoints and fields used are the same ones the SDK wraps, as listed in the official OpenAPI
  spec.
- **Alternatives:** the Rise SDK (heavier bundle, signing surface we must not use); raw `fetch` without
  validation (external data must be shape-checked before use).

## D-004 Liquidation price follows Phoenix's documented margin model

- **What:** Manual-entry liquidation uses `maintenance = initial margin × maintenanceBps / 10 000`,
  with initial margin at the tier's max leverage. See `phoenix-closed-market-rules.md`.
- **Why:** The plan's formula used a standalone maintenance-margin rate. Phoenix's docs define no
  such rate; maintenance is a factor of initial margin.
- **Alternatives:** the plan's generic isolated-margin formula (wrong for Phoenix); the SDK margin
  calculator (needs the full SDK, see D-003). Live `liquidationPrice` from trader state is still
  preferred when an address is given.

## D-005 Sessions and holidays from Phoenix's calendar, not an NYSE list

- **What:** The engine consumes Phoenix's `us_equities_extended` calendar document (weekly schedule
  plus date overrides), saved as a fixture and refreshed live.
- **Why:** It is the schedule Phoenix actually applies, including holidays and early closes, so
  Preflyt cannot drift from the venue.
- **Alternatives:** an NYSE holiday page (a second source that can disagree with Phoenix).

## D-006 No CORS proxy

- **What:** The browser calls `perp-api.phoenix.trade` directly.
- **Why:** The API returns `access-control-allow-origin: *` (verified 2026-12-05).
- **Alternatives:** the allowlisted serverless proxy in the plan; it stays unbuilt unless CORS changes.

## D-007 zod for external-data validation

- **What:** zod 4 in `packages/adapters`.
- **Why:** Shape-checks every external response before use, and is the library Phoenix's
  own SDK uses for its route schemas.
- **Alternatives:** hand-written guards (more code, weaker error paths).

## D-008 tsx for scripts

- **What:** `scripts/*.ts` run with `tsx`.
- **Why:** Runs TypeScript directly, including workspace packages that export source.
- **Alternatives:** compiling scripts with `tsc` first.

## D-009 decimal.js for prices, margins and fractions

- **What:** All engine arithmetic on money, prices and fractions uses `decimal.js`. Conversion to
  `number` happens only at the display edge.
- **Why:** Liquidation and band-edge comparisons must be exact. With floats, `0.1 + 0.2 !== 0.3`
  can flip a verdict at the boundary. decimal.js is small, dependency-free and mature.
- **Alternatives:** scaled `bigint` (manual scaling for every division); big.js (no `toFraction` or
  rounding-mode controls we may need).

## D-010 Luxon for time zones

- **What:** Session logic converts Phoenix's ET wall-clock windows to UTC instants with Luxon in the
  IANA zone `America/New_York`.
- **Why:** Correct across DST changes (8 Mar and 1 Nov 2026) with a clear API. It uses the platform
  `Intl` time-zone data, so there is no bundled tz database.
- **Alternatives:** date-fns-tz (more manual wall-time handling); the Temporal API (not yet available
  in every target browser without a large polyfill).

## D-011 Past closures from Phoenix's own price history

- **What:** Historical counts use Phoenix's public `/v1/market/{symbol}/stats` (5-minute index and
  mark) and `/v1/candles/{symbol}` (hourly mark range), saved per market under
  `fixtures/history/phoenix-closures/` by `pnpm build:closures`.
- **Why:** It is the venue's own index, mark and band behaviour, so it measures what actually
  liquidates a Phoenix position, and anyone can reproduce it from a public API without a key.
- **Alternatives:** daily stock OHLC (a proxy for Phoenix's snap, with licensing questions, see U6);
  only our own recordings (a single weekend by the deadline).

## D-012 The study document is generated

- **What:** `docs/research/phoenix-closed-market-study.md` is written by `pnpm study:closures`, which
  uses the engine's own crossing counts.
- **Why:** No number in it is typed by hand, so it cannot drift from the dataset or the engine.
- **Alternatives:** a hand-written analysis (numbers can go stale or be mistyped).

## D-013 React and Vite for the web app

- **What:** `apps/web` is a static React 19 app built with Vite 8. Charts are hand-written SVG.
- **Why:** A static site needs no server, deploys to GitHub Pages and keeps the read-only promise:
  the browser calls Phoenix's public API directly (it allows cross-origin reads). Vite was already in
  the workspace through Vitest, so the app adds only React and its Vite plugin. Two small charts did
  not justify a charting library.
- **Alternatives:** Next.js (server features not needed); a charting library (larger bundle, less
  control over labels and accessibility).

## D-014 One parsing path for live and recorded data

- **What:** Recorded mode replays the saved Phoenix responses through the same client and schemas
  as live mode, and evaluates everything as of the recording time.
- **Why:** A recorded value is validated exactly like a live one, and a weekend band is never mixed
  with a different moment's session. If live data fails, the app switches to the recording and
  says so on screen.
- **Alternatives:** separate fixture loaders (two code paths to keep in step).

## D-015 A quiet, print-like design system with self-hosted fonts

- **What:** Warm paper and ink themes (Day and Night), IBM Plex Sans and Mono served from the app
  (`@fontsource`), and colour kept for meaning: two validated chart series and the three status
  colours, each always paired with an icon or a word.
- **Why:** A risk tool should read like a manual, not a trading screen. Self-hosted fonts load
  without third-party requests and work offline; reserving colour keeps status unambiguous for
  colour-blind readers.
- **Alternatives:** a component library or a dark "trading terminal" theme (generic look, larger
  bundle); Google Fonts links (a third-party request on every visit and no offline mode).

## D-016 Check a wallet as one account, not position by position

- **What:** The wallet check shows every stock position together with Phoenix's live risk state,
  effective collateral and maintenance, and a stress test that moves all stock positions to their
  worst closed-market bound at once. Each position's stop loss is compared with the bounds. An
  invented example account, labelled SYNTHETIC, shows the check offline.
- **Why:** Phoenix's equity perps are cross-margined, and while the stock market is closed every
  stock perp is bounded at the same time. Each position's liquidation price assumes the others stay
  put, so an account can be liquidatable at the bounds even when no single liquidation price is
  inside them. Phoenix's docs confirm that stops trigger on the mark price, which is bounded while
  closed (rule R11).
- **Source:** `GET /v1/trader/state/{authority}` for trader PDA index 0 and 1, one panel per margin
  account (the cross account and each isolated subaccount). `/v1/view/trader` was dropped after it
  answered 404 for real accounts (verification V7).
- **Alternatives:** per-position checks only (misses the shared-collateral case); decoding Phoenix's
  on-chain trader accounts with the Rise SDK (a 14.6 MB dependency, D-003, for the same data).

## D-017 Views for every market and for Phoenix's own rules

- **What:** Besides the position check, an "All markets" view (where each stock perp's price sits
  inside its bounds, and how often past reopens landed nearer Phoenix's weekend price than the last
  real price) and a "Phoenix rule check" view (live bounds against the documented rule, the holiday
  calendar against NYSE's published schedule). `?view=markets` and `?view=rules` open them directly.
- **Why:** The closed-market rules decide every verdict, so their correctness is part of the
  product. Checking them in the open found SNDK's bound and the missing 2027 holidays
  (docs/research/phoenix-findings.md). Phoenix's weekend price is also useful on its own: across 788
  past closures the reopen landed nearer to it than to Friday's close 539 times.
- **Alternatives:** keep findings in a report only (stale as soon as Phoenix changes a value).

## D-018 Replay accounts over every past closure, through Phoenix's risk tiers

- **What:** Each margin account is replayed over every past closure that priced all of its stock
  positions: that closure's worst mark against each position (held to today's bounds) and then its
  reopen gap, applied to all positions together from today's band centre. The outcome is Phoenix's
  tier: above maintenance, liquidatable, backstop, high risk (ADL-eligible) or no collateral left.
  Thresholds come from each market's published `riskFactors`.
- **Why:** The worst-bound stress says what the rules allow; the replay says what Phoenix's own
  history did. Keeping each closure's moves together keeps the correlation between stocks (one bad
  weekend for every chip stock) without a model of it. Tiers beyond liquidation matter because a
  reopen gap can skip past them in one step, and the high-risk tier is where profitable traders on
  the other side can be auto-deleveraged.
- **Alternatives:** a parametric model of joint moves (assumes a distribution Phoenix's 26 closures
  cannot support); per-position counts only (misses shared collateral).

## D-019 Model Phoenix's closed-market price from its order book

- **What:** Phoenix's documented impact pricing (target from a $1 000 fill against its book, a
  continuous EMA toward it, held to the bounds) is implemented in the engine and applied to the
  live book: where the weekend price is being pulled, where it would be in 30 and 60 minutes if the
  book held, and whether that pull reaches a position's liquidation price. The time constant is the
  one measured by `pnpm study:impact` from a recording of all 52 books; the documented default is
  shown beside it.
- **Why:** While closed, the liquidation-relevant price is made on Phoenix's own book, which is
  public. The recording showed the documented formula explains the moves almost exactly
  (correlation about 0.99) at a 30-minute time constant rather than the documented 60.
- **Alternatives:** documented constant only (predicts half the observed speed); no model (leaves the
  most predictable part of the weekend unused). Offline mode uses books captured with the
  snapshot.

## D-020 Exchange-wide scan from public chain state, totals only

- **What:** `pnpm scan:exchange` reads Phoenix's trader index account (its address from
  `/v1/exchange/snapshot`) from Solana, decodes it and each indexed trader account with
  `@ellipsis-labs/rise`, then reads each owner's state from Phoenix's public API and runs the app's
  own model over all of them: when each stock position can be liquidated, the worst-bound stress, and
  the replay over past closures. Only totals are written, to `fixtures/research/exchange-scan.json`.
- **Why:** A single position's check says nothing about how the closed-market rules bear on the
  exchange as a whole. The trader index is public chain state, so anyone can repeat the count; that
  is what Solana offers here that an off-chain venue does not. The SDK decodes Phoenix's own account
  layouts, so no layout is guessed. It is a dev dependency of the web package used by the script
  only; the browser bundle does not import it (D-003 stands for the app).
- **Privacy:** no address, wallet or single account's figures are stored, logged or shown.
- **Alternatives:** the active-trader buffer alone (found fewer accounts with stock positions than
  the API: 23 against 29 on 6 Dec); `getProgramAccounts` over every trader account (heavy on public
  RPCs, and the index already lists the active ones); uniform price shocks as other tools use
  (ignores the bounds and the reopen, which are the point here).

## D-021 A "Check it yourself" view that asks Solana directly

- **What:** A fourth view lists the accounts Phoenix's API names (program, trader index, the chosen
  market) with explorer links, and on request asks a Solana node, from the browser, who owns each
  one. It also says which inputs come from the chain, which from Phoenix's API, and how to
  reproduce every number.
- **Why:** The question "why does this need Solana?" deserves a demonstration, not a claim. The
  exchange-wide count and the margin check against real accounts are only possible because trader
  accounts are public chain state; the page shows that and is plain about what stays off-chain.
- **Node:** Solana's own public endpoint refuses web pages (HTTP 403 for any `Origin`), so the page
  asks PublicNode's keyless endpoint and names it on screen; `VITE_SOLANA_RPC_URL` overrides it. The
  request is `getMultipleAccounts` with a zero-length data slice: owner and size only.
- **Alternatives:** a keyed RPC (a key in a web page is public); no live check (a claim only); an
  on-chain program of our own (nothing to write; it would add a signing surface to a read-only tool).

## D-022 Phoenix's order-aware liquidation rule, ported from its SDK

- **What:** `packages/engine/src/order-margin.ts` recomputes a market's initial margin at any price
  with the account's resting orders aggregated (the position's margin, plus the larger of the bid
  and ask sides' increase scaled by the tier's limit-order risk factor, plus the loss of any order
  that would fill against the account), and finds the liquidation price by bisection.
- **Why:** The margin check matched Phoenix on every position without resting orders but on fewer
  with them. Phoenix reports a per-order sum as `limitOrderMargin`, while its liquidation test uses
  this aggregate form; scaling the reported figure with price could not reproduce it.
- **Source:** the predicate in Phoenix's TypeScript SDK `@ellipsis-labs/rise` 0.13.0 (MIT):
  `initialMarginForAssetAtTicks`, `aggregateLimitOrderStateFromOrders` and
  `isLiquidatableAtTicks`. The order fields were confirmed on a live trader-state answer; only
  `active` orders count, as in the SDK. Amounts are dollars, not quote lots, so Phoenix's rounding
  to the micro-dollar is not reproduced.
- **Alternatives:** call the SDK directly (pulls the SDK into the engine and the browser bundle,
  and works in ticks and lots the app does not otherwise use); keep the linear model and caveat it
  (leaves a known, fixable gap in the margin check).
