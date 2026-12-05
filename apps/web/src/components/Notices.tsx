import { Dec } from "@preflyt/engine";
import type { DataMode, MarketSnapshot } from "../data/source.js";
import { etTime, pct, usd } from "../model/format.js";
import type { Shared } from "../start.js";

interface Props {
  readonly liveFailed: boolean;
  readonly snapshot: MarketSnapshot | null;
  readonly mode: DataMode;
  readonly shared: Shared;
}

/** Banners for anything that changes how the page's numbers should be read. */
export function Notices({ liveFailed, snapshot, mode, shared }: Props) {
  return (
    <>
      {liveFailed && (
        <div className="notice" role="status">
          <span className="live-dot recorded" aria-hidden="true" />
          Phoenix&apos;s live data did not load, so this page shows the recording from{" "}
          {snapshot ? etTime(new Date(snapshot.retrievedAt)) : "5 Dec 2026"}. Every number is
          labelled RECORDED.
        </div>
      )}
      {!liveFailed && snapshot?.mode === "RECORDED" && (
        <div className="notice" role="status">
          <span className="live-dot recorded" aria-hidden="true" />
          Recorded data: Phoenix as of {etTime(new Date(snapshot.retrievedAt))}, during the weekend
          closure. Works offline; the page is shown as of that moment.
        </div>
      )}
      {shared && "error" in shared && (
        <div className="notice">This shared link could not be read ({shared.error}).</div>
      )}
      {shared && "report" in shared && (
        <div className="notice">
          Opened from a shared check made {etTime(new Date(shared.report.evaluatedAt))} with{" "}
          {shared.report.market.source} data (last real price{" "}
          {usd(new Dec(shared.report.market.referencePriceUsd))}, bounds ±
          {pct(new Dec(shared.report.market.boundFraction))}). It is re-run below with{" "}
          {snapshot?.mode ?? mode} data.
        </div>
      )}
    </>
  );
}
