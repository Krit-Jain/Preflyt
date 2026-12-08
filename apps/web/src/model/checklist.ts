import type { CrossingCount, Dec } from "@preflyt/engine";
import type { StopReach } from "./account.js";
import type { CheckResult } from "./check.js";
import { duration, etTime, leverage, pct, until, usd } from "./format.js";
import type { TimelineEntry } from "./timeline.js";

export type ItemStatus = "pass" | "caution" | "fail" | "info";

export interface ChecklistItem {
  readonly id: "session" | "bounds" | "stop" | "history" | "length" | "earnings";
  readonly title: string;
  readonly status: ItemStatus;
  readonly summary: string;
  /** Section the item explains, for in-page navigation. */
  readonly target: string;
}

export interface ChecklistInput {
  readonly result: CheckResult;
  /** Past crossings at this position's distance; null while loading or without history. */
  readonly history: CrossingCount | null;
  /** The current closed period, or the next one. */
  readonly closure: TimelineEntry;
  readonly at: Date;
  /** Phoenix's stop-loss for a wallet position, when one is set. */
  readonly stop?: { readonly priceUsd: Dec; readonly reach: StopReach } | null;
}

const DAY_MS = 86_400_000;

function boundsItem(result: CheckResult): ChecklistItem {
  const { closure, liquidationPriceUsd: liq, crossoverLeverage } = result.verdict;
  const base = { id: "bounds", title: "Liquidation vs. bounds", target: "explorer" } as const;
  switch (closure.exposure) {
    case "EXPOSED_DURING_CLOSURE":
      return {
        ...base,
        status: "fail",
        summary: `${liq ? usd(liq) : ""} is inside the bounds: reachable while closed. Crossover is ${leverage(crossoverLeverage)}.`,
      };
    case "EXPOSED_AT_REOPEN_ONLY":
      return {
        ...base,
        status: "caution",
        summary: `${liq ? usd(liq) : ""} is outside the bounds: only a reopen move of ${closure.adverseDistanceFraction ? pct(closure.adverseDistanceFraction) : "–"} reaches it.`,
      };
    case "ALREADY_LIQUIDATABLE":
      return {
        ...base,
        status: "fail",
        summary: "Already at its liquidation price at the last real-market price.",
      };
    case "NOT_LIQUIDATABLE_BY_PRICE":
      return {
        ...base,
        status: "pass",
        summary: "No liquidation price: the position is fully backed.",
      };
  }
}

function historyItem(history: CrossingCount | null): ChecklistItem {
  const base = { id: "history", title: "Past closures", target: "history" } as const;
  if (!history || history.sampleSize === 0)
    return { ...base, status: "info", summary: "No measured closures for this market yet." };
  const thin = history.isSufficient ? "" : " Fewer than 20 closures.";
  return {
    ...base,
    status: history.total > 0 ? "caution" : "pass",
    summary: `${history.total} of the past ${history.sampleSize} would have crossed (${history.duringClosure} while closed, ${history.atReopenOnly} at reopen).${thin}`,
  };
}

function stopItem(stop: NonNullable<ChecklistInput["stop"]>): ChecklistItem {
  const price = usd(stop.priceUsd);
  return {
    id: "stop",
    title: "Stop loss",
    target: "explorer",
    ...(stop.reach === "inside"
      ? {
          status: "info",
          summary: `${price} is inside the bounds: the closed-market mark can reach it, and Phoenix limits its fill to the bounds.`,
        }
      : {
          status: "caution",
          summary: `${price} is beyond the bounds: the closed-market mark cannot reach it, so the first time it can trigger is the reopen, when the price may already be past it.`,
        }),
  };
}

export function buildChecklist({
  result,
  history,
  closure,
  at,
  stop,
}: ChecklistInput): ChecklistItem[] {
  const closed = result.verdict.regime.regime === "CLOSED";
  const earnings = result.verdict.nextEarnings;
  const earningsSoon =
    earnings !== null && Date.parse(`${earnings.date}T12:00:00Z`) - at.getTime() <= 7 * DAY_MS;
  const lengthNotes = [
    closure.overrideDates.length > 0 ? "includes a holiday or early close" : "",
    closure.beyondListedHolidays ? "beyond Phoenix's listed holidays" : "",
  ].filter(Boolean);

  return [
    {
      id: "session",
      title: "Market session",
      status: "info",
      target: "session",
      summary: closed
        ? `Closed now. Reopens ${etTime(closure.reopenUtc)}, ${until(closure.reopenUtc, at)}.`
        : `Open now. Next closure ${etTime(closure.startUtc)}, ${until(closure.startUtc, at)}.`,
    },
    boundsItem(result),
    ...(stop ? [stopItem(stop)] : []),
    historyItem(history),
    {
      id: "length",
      title: "Closure length",
      status: closure.overrideDates.length > 0 ? "caution" : "info",
      target: "timeline",
      summary: `${duration(closure.durationMs)} without external prices${lengthNotes.length ? `; ${lengthNotes.join(", ")}` : ""}.`,
    },
    {
      id: "earnings",
      title: "Earnings",
      status: earningsSoon ? "caution" : "pass",
      target: "explorer",
      summary: earnings
        ? `${earningsSoon ? "Within 7 days" : "Next"}: ${earnings.date}${earnings.time === "amc" ? ", after the close" : earnings.time === "bmo" ? ", before the open" : ""}.`
        : "No earnings date listed by Phoenix.",
    },
  ];
}
