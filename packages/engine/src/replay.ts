import { Dec, toDec, type DecimalInput } from "./decimal.js";
import type { Side } from "./liquidation.js";
import { initialMarginAt, type MarginTier, type RestingOrder } from "./order-margin.js";

/**
 * Phoenix's escalating risk tiers, from its account-health docs: market
 * liquidation below maintenance, backstop transfer below the backstop threshold,
 * ADL eligibility below the high-risk threshold, and no collateral left at all.
 */
export type RiskTier = "healthy" | "liquidatable" | "backstop" | "highRisk" | "underwater";

const ORDER: readonly RiskTier[] = [
  "healthy",
  "liquidatable",
  "backstop",
  "highRisk",
  "underwater",
];

/** A market's published risk factors, as fractions (Phoenix publishes basis points). */
export interface RiskFactors {
  /** Maintenance margin as a fraction of initial margin. */
  readonly maintenanceFraction: DecimalInput;
  readonly backstopFraction: DecimalInput;
  readonly highRiskFraction: DecimalInput;
  /** Share of positive unrealised PnL that counts as collateral. */
  readonly upnlFraction: DecimalInput;
}

export interface ReplayLine {
  readonly symbol: string;
  readonly side: Side;
  readonly sizeBase: DecimalInput;
  /** Today's mark: the price the account's equity is measured at now. */
  readonly markUsd: DecimalInput;
  /** Today's last external price, the centre of the closed-market band. */
  readonly referenceUsd: DecimalInput;
  /** Phoenix's maintenance margin for this position now. */
  readonly maintenanceUsd: DecimalInput;
  /** Today's closed-market bounds; the mark cannot leave them while closed. */
  readonly band: { readonly minUsd: DecimalInput; readonly maxUsd: DecimalInput };
  readonly factors: RiskFactors;
  /**
   * The position's resting orders and the market's tiers. With them, margin at
   * each price follows Phoenix's order-aware rule; without, the reported
   * maintenance scales with price, which matches Phoenix when there are no orders.
   */
  readonly orderMargin?: {
    readonly orders: readonly RestingOrder[];
    readonly tiers: readonly MarginTier[];
  };
}

export interface ReplayAccount {
  /** Phoenix's effective collateral now. */
  readonly equityUsd: DecimalInput;
  readonly lines: readonly ReplayLine[];
  /** Maintenance of positions without closed-market history (e.g. crypto), held fixed. */
  readonly otherMaintenanceUsd: DecimalInput;
  /** Needed when otherMaintenanceUsd is above zero. */
  readonly otherFactors?: RiskFactors;
}

/** One symbol's measured moves over a past closure, relative to that closure's band centre. */
export interface ScenarioMove {
  readonly maxDownFraction: DecimalInput;
  readonly maxUpFraction: DecimalInput;
  readonly gapFraction: DecimalInput;
}

export interface Scenario {
  readonly startUtc: Date;
  readonly reopenUtc: Date;
  readonly moves: Readonly<Record<string, ScenarioMove>>;
}

export interface Thresholds {
  readonly maintenanceUsd: Dec;
  readonly backstopUsd: Dec;
  readonly highRiskUsd: Dec;
}

export interface StateAt extends Thresholds {
  readonly equityUsd: Dec;
  readonly tier: RiskTier;
}

export interface ScenarioOutcome {
  readonly startUtc: Date;
  readonly reopenUtc: Date;
  /** Every position at its worst mark of that closure at once, inside today's bounds. */
  readonly during: StateAt;
  /** Every position at that closure's reopen gap, applied from today's band centre. */
  readonly reopen: StateAt;
}

export interface ReplayResult {
  readonly now: StateAt;
  readonly sampleSize: number;
  readonly outcomes: readonly ScenarioOutcome[];
  /** Closures skipped because a position's market was not priced then. */
  readonly incomplete: readonly { readonly startUtc: Date; readonly missing: readonly string[] }[];
  readonly count: { duringClosure: number; atReopenOnly: number; neither: number };
  readonly worst: { duringClosure: RiskTier | null; atReopen: RiskTier | null };
}

/** Each threshold counts as breached at equality, like the rest of the engine. */
export function tierFor(equityUsd: Dec, t: Thresholds): RiskTier {
  if (equityUsd.lte(0)) return "underwater";
  if (equityUsd.lte(t.highRiskUsd)) return "highRisk";
  if (equityUsd.lte(t.backstopUsd)) return "backstop";
  if (equityUsd.lte(t.maintenanceUsd)) return "liquidatable";
  return "healthy";
}

function thresholdsOf(maintenanceUsd: Dec, factors: RiskFactors): Thresholds {
  const initial = maintenanceUsd.div(toDec(factors.maintenanceFraction, "maintenanceFraction"));
  return {
    maintenanceUsd,
    backstopUsd: initial.times(toDec(factors.backstopFraction, "backstopFraction")),
    highRiskUsd: initial.times(toDec(factors.highRiskFraction, "highRiskFraction")),
  };
}

function add(a: Thresholds, b: Thresholds): Thresholds {
  return {
    maintenanceUsd: a.maintenanceUsd.plus(b.maintenanceUsd),
    backstopUsd: a.backstopUsd.plus(b.backstopUsd),
    highRiskUsd: a.highRiskUsd.plus(b.highRiskUsd),
  };
}

function clamp(value: Dec, min: Dec, max: Dec): Dec {
  return Dec.min(Dec.max(value, min), max);
}

interface Priced {
  readonly line: ReplayLine;
  readonly priceUsd: Dec;
}

/** Equity and thresholds with each position at the given price; margins scale with price. */
function stateAt(account: ReplayAccount, priced: readonly Priced[], base: Thresholds): StateAt {
  let equity = toDec(account.equityUsd, "equityUsd");
  let thresholds = base;
  for (const { line, priceUsd } of priced) {
    const size = toDec(line.sizeBase, "sizeBase");
    const mark = toDec(line.markUsd, "markUsd");
    const move = priceUsd.minus(mark).times(size);
    const pnl = line.side === "long" ? move : move.neg();
    equity = equity.plus(pnl.gt(0) ? pnl.times(toDec(line.factors.upnlFraction, "upnl")) : pnl);
    const maintenance = line.orderMargin
      ? initialMarginAt(
          {
            positionBase: line.side === "long" ? size : size.neg(),
            orders: line.orderMargin.orders,
            tiers: line.orderMargin.tiers,
            markUsd: mark,
          },
          priceUsd,
        ).times(toDec(line.factors.maintenanceFraction, "maintenanceFraction"))
      : toDec(line.maintenanceUsd, "maintenanceUsd").times(priceUsd).div(mark);
    thresholds = add(thresholds, thresholdsOf(maintenance, line.factors));
  }
  return { equityUsd: equity, ...thresholds, tier: tierFor(equity, thresholds) };
}

function worse(a: RiskTier | null, b: RiskTier): RiskTier {
  return a === null || ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a;
}

/**
 * Historical simulation of an account over every past closure: each closure's
 * measured moves are applied to all positions together, so moves that came
 * together (one bad weekend for every chip stock) are kept together. During the
 * closure each position takes that closure's worst mark against it, held to
 * today's bounds; that is an upper bound, since the extremes need not have
 * coincided. At reopen each position takes that closure's full gap.
 */
export function replayAccount(
  account: ReplayAccount,
  scenarios: readonly Scenario[],
): ReplayResult {
  const otherMaintenance = toDec(account.otherMaintenanceUsd, "otherMaintenanceUsd");
  if (otherMaintenance.gt(0) && !account.otherFactors) {
    throw new RangeError("otherFactors are required when other positions carry maintenance");
  }
  const zero = new Dec(0);
  const base: Thresholds = account.otherFactors
    ? thresholdsOf(otherMaintenance, account.otherFactors)
    : { maintenanceUsd: zero, backstopUsd: zero, highRiskUsd: zero };
  const now = stateAt(
    account,
    account.lines.map((line) => ({ line, priceUsd: toDec(line.markUsd, "markUsd") })),
    base,
  );

  const outcomes: ScenarioOutcome[] = [];
  const incomplete: ReplayResult["incomplete"][number][] = [];
  for (const s of scenarios) {
    const missing = account.lines.filter((l) => !s.moves[l.symbol]).map((l) => l.symbol);
    if (missing.length > 0) {
      incomplete.push({ startUtc: s.startUtc, missing });
      continue;
    }
    const during: Priced[] = [];
    const reopen: Priced[] = [];
    for (const line of account.lines) {
      const move = s.moves[line.symbol] as ScenarioMove;
      const centre = toDec(line.referenceUsd, "referenceUsd");
      const worst =
        line.side === "long"
          ? centre.times(new Dec(1).minus(toDec(move.maxDownFraction, "maxDownFraction")))
          : centre.times(new Dec(1).plus(toDec(move.maxUpFraction, "maxUpFraction")));
      const band = line.band;
      during.push({
        line,
        priceUsd: clamp(
          worst,
          toDec(band.minUsd, "band.minUsd"),
          toDec(band.maxUsd, "band.maxUsd"),
        ),
      });
      reopen.push({
        line,
        priceUsd: centre.times(new Dec(1).plus(toDec(move.gapFraction, "gapFraction"))),
      });
    }
    outcomes.push({
      startUtc: s.startUtc,
      reopenUtc: s.reopenUtc,
      during: stateAt(account, during, base),
      reopen: stateAt(account, reopen, base),
    });
  }

  const count = { duringClosure: 0, atReopenOnly: 0, neither: 0 };
  let worstDuring: RiskTier | null = null;
  let worstReopen: RiskTier | null = null;
  for (const o of outcomes) {
    if (o.during.tier !== "healthy") count.duringClosure += 1;
    else if (o.reopen.tier !== "healthy") count.atReopenOnly += 1;
    else count.neither += 1;
    worstDuring = worse(worstDuring, o.during.tier);
    worstReopen = worse(worstReopen, o.reopen.tier);
  }
  return {
    now,
    sampleSize: outcomes.length,
    outcomes,
    incomplete,
    count,
    worst: { duringClosure: worstDuring, atReopen: worstReopen },
  };
}
