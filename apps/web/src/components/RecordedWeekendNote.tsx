import type { Dec } from "@preflyt/engine";
import { RECORDED_WEEKEND } from "../data/reopen.js";
import { pct, shortDate } from "../model/format.js";
import type { ClosureDataset } from "../model/history.js";
import { compareRecordedWeekend } from "../model/recorded-weekend.js";
import { Label } from "./Label.js";

const STUDY =
  "https://github.com/Krit-Jain/Preflyt/blob/main/docs/research/phoenix-weekend-reopen.md";

const signed = (f: Dec) => `${f.isNeg() ? "−" : "+"}${pct(f.abs())}`;

/** The weekend Preflyt recorded live for this market, set against its own past closures. */
export function RecordedWeekendNote({
  symbol,
  dataset,
}: {
  readonly symbol: string;
  readonly dataset: ClosureDataset | null;
}) {
  const w = compareRecordedWeekend(
    RECORDED_WEEKEND.markets.get(symbol),
    RECORDED_WEEKEND.reachedBound,
    dataset,
  );
  if (!w) return null;
  return (
    <p className="small" style={{ margin: "0 0 12px" }}>
      <Label kind="RECORDED" /> Recorded live, the weekend closure that ended{" "}
      {shortDate(w.reopenedAt)} (ET): Phoenix&apos;s price for {symbol} moved{" "}
      <strong className="num">{signed(w.driftFraction)}</strong> while closed
      {w.reachedBound ? " and reached its bound" : ""}, then jumped{" "}
      <strong className="num">{signed(w.snapFraction)}</strong> when the market reopened.{" "}
      {w.pastCount > 0
        ? `That jump was larger than ${w.pastSmaller} of its ${w.pastCount} past ones.`
        : "There is no past closure to compare it with."}{" "}
      <a href={STUDY} rel="noreferrer">
        The recorded weekend
      </a>
    </p>
  );
}
