import {
  assessClosure,
  Dec,
  type ClosureExposure,
  type RiskTier,
  type Scenario,
} from "@preflyt/engine";
import type { VenueAccount } from "@preflyt/adapters";
import type { MarketSnapshot } from "../data/source.js";
import { stressAtBounds, type BandOf } from "./account.js";
import { marketSummary } from "./market.js";
import { replayVenueAccount } from "./replay.js";

export const TIERS: readonly RiskTier[] = [
  "healthy",
  "liquidatable",
  "backstop",
  "highRisk",
  "underwater",
];

export interface Bucket {
  readonly positions: number;
  readonly notionalUsd: string;
}

/** Below this many past closures a replay is flagged as thin. */
export const THIN_HISTORY = 20;

/** Upper edges of the adverse-move buckets, as fractions of the band centre. */
const GAP_EDGES = ["0.1", "0.2", "0.5"] as const;

export interface GapBucket extends Bucket {
  /** The bucket's upper edge; null for the open-ended last bucket. */
  readonly upToFraction: string | null;
}

export interface ClosureCount {
  readonly startUtc: string;
  /** Accounts below maintenance while closed or at the reopen of this closure. */
  readonly accounts: number;
  readonly notionalUsd: string;
}

/** Totals only: nothing here identifies a trader or an account. */
export interface ExchangeSummary {
  readonly accounts: number;
  readonly positions: number;
  readonly notionalUsd: string;
  readonly longNotionalUsd: string;
  readonly shortNotionalUsd: string;
  /** Phoenix's published open interest across the same markets, at the mark. */
  readonly openInterestUsd: string;
  /** Per market, the larger of the long and short totals found, summed: comparable to open interest. */
  readonly largerSideNotionalUsd: string;
  /** Stock positions by when Phoenix's closed-market rules let them be liquidated. */
  readonly exposure: Readonly<Record<ClosureExposure, Bucket>>;
  /** Positions liquidatable at the reopen only, by the gap their liquidation needs. */
  readonly gapNeeded: readonly GapBucket[];
  /** The smallest such gap; null when there is none. */
  readonly nearestGapFraction: string | null;
  /** Accounts whose stock positions all at their worst bound at once leave them liquidatable. */
  readonly stress: { readonly holds: number; readonly fails: number };
  readonly replay: {
    /** Accounts replayed over at least one past closure. */
    readonly accounts: number;
    /** Accounts no past closure priced in full, so not replayed (e.g. a recently listed market). */
    readonly noHistory: number;
    /** Replayed accounts with fewer than THIN_HISTORY closures. */
    readonly thinHistory: number;
    /** The fewest past closures any replayed account was replayed over. */
    readonly minSample: number;
    readonly maxSample: number;
    /** Accounts by the worst tier any past closure would have put them in. */
    readonly worstDuring: Readonly<Record<RiskTier, number>>;
    readonly worstAtReopen: Readonly<Record<RiskTier, number>>;
    /** The past closure that would have put the most accounts below maintenance at once. */
    readonly worstClosure: ClosureCount | null;
  };
}

function emptyTiers(): Record<RiskTier, number> {
  return { healthy: 0, liquidatable: 0, backstop: 0, highRisk: 0, underwater: 0 };
}

/** Summarises every margin account with a stock-perp position under the closed-market rules. */
export function summarizeExchange(
  accounts: readonly VenueAccount[],
  snapshot: MarketSnapshot,
  scenarios: readonly Scenario[],
  at: Date,
): ExchangeSummary {
  const exposure: Record<ClosureExposure, { positions: number; notional: Dec }> = {
    EXPOSED_DURING_CLOSURE: { positions: 0, notional: new Dec(0) },
    EXPOSED_AT_REOPEN_ONLY: { positions: 0, notional: new Dec(0) },
    ALREADY_LIQUIDATABLE: { positions: 0, notional: new Dec(0) },
    NOT_LIQUIDATABLE_BY_PRICE: { positions: 0, notional: new Dec(0) },
  };
  const bands = new Map<string, BandOf>();
  let held = 0;
  let positions = 0;
  let notional = new Dec(0);
  let longNotional = new Dec(0);
  let shortNotional = new Dec(0);
  const sides = new Map<string, { long: Dec; short: Dec }>();
  let holds = 0;
  let fails = 0;
  let replayed = 0;
  let noHistory = 0;
  let thinHistory = 0;
  const gaps = [...GAP_EDGES, null].map((edge) => ({
    edge: edge === null ? null : new Dec(edge),
    positions: 0,
    notional: new Dec(0),
  }));
  let nearest: Dec | null = null;
  let minSample = Infinity;
  let maxSample = 0;
  const worstDuring = emptyTiers();
  const worstAtReopen = emptyTiers();
  const byClosure = new Map<string, { accounts: number; notional: Dec }>();

  for (const account of accounts) {
    let stockNotional = new Dec(0);
    let stockPositions = 0;
    for (const p of account.positions) {
      const summary = marketSummary(snapshot, p.symbol, at);
      if (!summary) continue;
      bands.set(p.symbol, summary);
      const { exposure: kind, adverseDistanceFraction: distance } = assessClosure({
        side: p.side,
        liquidationPriceUsd: p.liquidationPriceUsd,
        referencePriceUsd: summary.referenceUsd,
        boundFraction: summary.boundFraction,
      });
      exposure[kind].positions += 1;
      if (kind === "EXPOSED_AT_REOPEN_ONLY" && distance) {
        const gap = gaps.find((g) => g.edge === null || distance.lte(g.edge));
        if (gap) {
          gap.positions += 1;
          gap.notional = gap.notional.plus(p.positionValueUsd);
        }
        nearest = nearest === null ? distance : Dec.min(nearest, distance);
      }
      exposure[kind].notional = exposure[kind].notional.plus(p.positionValueUsd);
      stockNotional = stockNotional.plus(p.positionValueUsd);
      if (p.side === "long") longNotional = longNotional.plus(p.positionValueUsd);
      else shortNotional = shortNotional.plus(p.positionValueUsd);
      const side = sides.get(p.symbol) ?? { long: new Dec(0), short: new Dec(0) };
      side[p.side] = side[p.side].plus(p.positionValueUsd);
      sides.set(p.symbol, side);
      stockPositions += 1;
    }
    if (stockPositions === 0) continue;
    held += 1;
    positions += stockPositions;
    notional = notional.plus(stockNotional);

    if (stressAtBounds(account, bands).holds) holds += 1;
    else fails += 1;

    const replay = replayVenueAccount(account, snapshot, scenarios, at);
    if (!replay || replay.result.sampleSize === 0) {
      noHistory += 1;
      continue;
    }
    const { result } = replay;
    replayed += 1;
    if (result.sampleSize < THIN_HISTORY) thinHistory += 1;
    minSample = Math.min(minSample, result.sampleSize);
    maxSample = Math.max(maxSample, result.sampleSize);
    worstDuring[result.worst.duringClosure ?? "healthy"] += 1;
    worstAtReopen[result.worst.atReopen ?? "healthy"] += 1;
    for (const o of result.outcomes) {
      const key = o.startUtc.toISOString();
      const entry = byClosure.get(key) ?? { accounts: 0, notional: new Dec(0) };
      if (o.during.tier !== "healthy" || o.reopen.tier !== "healthy") {
        entry.accounts += 1;
        entry.notional = entry.notional.plus(stockNotional);
      }
      byClosure.set(key, entry);
    }
  }

  let worstClosure: ClosureCount | null = null;
  for (const [startUtc, entry] of [...byClosure.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (entry.accounts > 0 && entry.accounts > (worstClosure?.accounts ?? 0)) {
      worstClosure = { startUtc, accounts: entry.accounts, notionalUsd: entry.notional.toFixed(2) };
    }
  }

  // Each contract has a long and a short side; open interest counts it once.
  let openInterest = new Dec(0);
  for (const stats of snapshot.stats.values()) {
    if (!snapshot.markets.some((m) => m.symbol === stats.symbol)) continue;
    openInterest = openInterest.plus(new Dec(stats.open_interest ?? 0).times(stats.mark_price));
  }

  const bucket = (k: ClosureExposure): Bucket => ({
    positions: exposure[k].positions,
    notionalUsd: exposure[k].notional.toFixed(2),
  });
  return {
    accounts: held,
    positions,
    notionalUsd: notional.toFixed(2),
    longNotionalUsd: longNotional.toFixed(2),
    shortNotionalUsd: shortNotional.toFixed(2),
    openInterestUsd: openInterest.toFixed(2),
    largerSideNotionalUsd: [...sides.values()]
      .reduce((sum, side) => sum.plus(Dec.max(side.long, side.short)), new Dec(0))
      .toFixed(2),
    gapNeeded: gaps.map((g) => ({
      upToFraction: g.edge === null ? null : g.edge.toString(),
      positions: g.positions,
      notionalUsd: g.notional.toFixed(2),
    })),
    nearestGapFraction: nearest === null ? null : (nearest as Dec).toFixed(6),
    exposure: {
      EXPOSED_DURING_CLOSURE: bucket("EXPOSED_DURING_CLOSURE"),
      EXPOSED_AT_REOPEN_ONLY: bucket("EXPOSED_AT_REOPEN_ONLY"),
      ALREADY_LIQUIDATABLE: bucket("ALREADY_LIQUIDATABLE"),
      NOT_LIQUIDATABLE_BY_PRICE: bucket("NOT_LIQUIDATABLE_BY_PRICE"),
    },
    stress: { holds, fails },
    replay: {
      accounts: replayed,
      noHistory,
      thinHistory,
      minSample: replayed === 0 ? 0 : minSample,
      maxSample,
      worstDuring,
      worstAtReopen,
      worstClosure,
    },
  };
}
