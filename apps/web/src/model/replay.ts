import {
  Dec,
  observationFromRecord,
  replayAccount,
  type ReplayLine,
  type ReplayResult,
  type RiskFactors,
  type Scenario,
  type ScenarioMove,
} from "@preflyt/engine";
import type { MarketView, VenueAccount } from "@preflyt/adapters";
import type { MarketSnapshot } from "../data/source.js";
import type { ClosureDataset } from "./history.js";
import { marketSummary } from "./market.js";

const BPS = 10_000;

/** Phoenix publishes risk factors in basis points of initial margin. */
export function factorsOf(published: MarketView["riskFactors"]): RiskFactors {
  return {
    maintenanceFraction: new Dec(published.maintenanceBps).div(BPS),
    backstopFraction: new Dec(published.backstopBps).div(BPS),
    highRiskFraction: new Dec(published.highRiskBps).div(BPS),
    upnlFraction: new Dec(published.upnlBps).div(BPS),
  };
}

/**
 * The strictest of several markets' factors: highest thresholds, least uPnL
 * credit. Used for positions the replay holds fixed, whose maintenance Phoenix
 * reports only as part of the account total.
 */
export function strictestFactors(all: readonly MarketView["riskFactors"][]): RiskFactors | null {
  if (all.length === 0) return null;
  const pick = (f: (r: MarketView["riskFactors"]) => number, max: boolean) =>
    new Dec((max ? Math.max : Math.min)(...all.map(f))).div(BPS);
  return {
    maintenanceFraction: pick((r) => r.maintenanceBps, false),
    backstopFraction: pick((r) => r.backstopBps, true),
    highRiskFraction: pick((r) => r.highRiskBps, true),
    upnlFraction: pick((r) => r.upnlBps, false),
  };
}

/** Every past closure as one scenario: each market's moves over that same closure. */
export function scenariosFrom(datasets: readonly ClosureDataset[]): Scenario[] {
  const byStart = new Map<string, { reopenUtc: string; moves: Record<string, ScenarioMove> }>();
  for (const dataset of datasets) {
    for (const record of dataset.closures) {
      const o = observationFromRecord(record);
      const entry = byStart.get(record.startUtc) ?? { reopenUtc: record.reopenUtc, moves: {} };
      entry.moves[dataset.symbol] = {
        maxDownFraction: o.maxDownFraction,
        maxUpFraction: o.maxUpFraction,
        gapFraction: o.gapFraction,
      };
      byStart.set(record.startUtc, entry);
    }
  }
  return [...byStart.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([start, e]) => ({
      startUtc: new Date(start),
      reopenUtc: new Date(e.reopenUtc),
      moves: e.moves,
    }));
}

export interface AccountReplay {
  readonly result: ReplayResult;
  /** Positions held at today's price, such as crypto perps. */
  readonly heldFixed: readonly string[];
}

/** Replays one Phoenix margin account over every past closure. */
export function replayVenueAccount(
  account: VenueAccount,
  snapshot: MarketSnapshot,
  scenarios: readonly Scenario[],
  at: Date,
): AccountReplay | null {
  const lines: ReplayLine[] = [];
  const heldFixed: string[] = [...account.otherSymbols];
  let lineMaintenance = new Dec(0);
  for (const p of account.positions) {
    const summary = marketSummary(snapshot, p.symbol, at);
    const published = snapshot.riskFactors.get(p.symbol);
    if (!summary || !published) {
      heldFixed.push(p.symbol);
      continue;
    }
    lineMaintenance = lineMaintenance.plus(p.maintenanceMarginUsd);
    lines.push({
      symbol: p.symbol,
      side: p.side,
      sizeBase: p.sizeBase,
      markUsd: summary.markUsd,
      referenceUsd: summary.referenceUsd,
      maintenanceUsd: p.maintenanceMarginUsd,
      band: { minUsd: summary.bandMinUsd, maxUsd: summary.bandMaxUsd },
      factors: factorsOf(published),
      // Resting orders change margin non-linearly; Phoenix's own rule recomputes it at each price.
      ...(p.orders && p.orders.length > 0 && summary.marginTiers
        ? { orderMargin: { orders: p.orders, tiers: summary.marginTiers } }
        : {}),
    });
  }
  if (lines.length === 0) return null;
  // Rounding in Phoenix's totals can leave a few cents; never a negative remainder.
  const other = Dec.max(new Dec(account.maintenanceMarginUsd).minus(lineMaintenance), 0);
  // A held position whose market is not listed takes the strictest factors Phoenix publishes.
  const known = heldFixed.flatMap((s) => {
    const f = snapshot.riskFactors.get(s);
    return f ? [f] : [];
  });
  const otherFactors =
    known.length === heldFixed.length
      ? strictestFactors(known)
      : strictestFactors([...snapshot.riskFactors.values()]);
  const result = replayAccount(
    {
      equityUsd: account.effectiveCollateralUsd,
      lines,
      otherMaintenanceUsd: otherFactors ? other : 0,
      ...(otherFactors ? { otherFactors } : {}),
    },
    scenarios,
  );
  return { result, heldFixed };
}
