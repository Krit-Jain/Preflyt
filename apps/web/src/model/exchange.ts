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
  /** Stock positions by when Phoenix's closed-market rules let them be liquidated. */
  readonly exposure: Readonly<Record<ClosureExposure, Bucket>>;
  /** Accounts whose stock positions all at their worst bound at once leave them liquidatable. */
  readonly stress: { readonly holds: number; readonly fails: number };
  readonly replay: {
    readonly accounts: number;
    /** The fewest past closures any account was replayed over. */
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
  let holds = 0;
  let fails = 0;
  let replayed = 0;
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
      const { exposure: kind } = assessClosure({
        side: p.side,
        liquidationPriceUsd: p.liquidationPriceUsd,
        referencePriceUsd: summary.referenceUsd,
        boundFraction: summary.boundFraction,
      });
      exposure[kind].positions += 1;
      exposure[kind].notional = exposure[kind].notional.plus(p.positionValueUsd);
      stockNotional = stockNotional.plus(p.positionValueUsd);
      stockPositions += 1;
    }
    if (stockPositions === 0) continue;
    held += 1;
    positions += stockPositions;
    notional = notional.plus(stockNotional);

    if (stressAtBounds(account, bands).holds) holds += 1;
    else fails += 1;

    const replay = replayVenueAccount(account, snapshot, scenarios, at);
    if (!replay) continue;
    const { result } = replay;
    replayed += 1;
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

  const bucket = (k: ClosureExposure): Bucket => ({
    positions: exposure[k].positions,
    notionalUsd: exposure[k].notional.toFixed(2),
  });
  return {
    accounts: held,
    positions,
    notionalUsd: notional.toFixed(2),
    exposure: {
      EXPOSED_DURING_CLOSURE: bucket("EXPOSED_DURING_CLOSURE"),
      EXPOSED_AT_REOPEN_ONLY: bucket("EXPOSED_AT_REOPEN_ONLY"),
      ALREADY_LIQUIDATABLE: bucket("ALREADY_LIQUIDATABLE"),
      NOT_LIQUIDATABLE_BY_PRICE: bucket("NOT_LIQUIDATABLE_BY_PRICE"),
    },
    stress: { holds, fails },
    replay: {
      accounts: replayed,
      minSample: replayed === 0 ? 0 : minSample,
      maxSample,
      worstDuring,
      worstAtReopen,
      worstClosure,
    },
  };
}
