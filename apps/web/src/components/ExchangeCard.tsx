import { Dec } from "@preflyt/engine";
import { EXCHANGE_SCAN, TRADING_DAY_SCAN } from "../data/exchange-scan-result.js";
import { THIN_HISTORY, type GapBucket } from "../model/exchange.js";
import { pct, shortDate, usdShort } from "../model/format.js";
import { Label } from "./Label.js";

const CHECK_URL =
  "https://github.com/Krit-Jain/Preflyt/blob/main/docs/research/margin-model-check.md";
const SCRIPT_URL =
  "https://github.com/Krit-Jain/Preflyt/blob/main/apps/web/scripts/scan-exchange.ts";

function bucketName(buckets: readonly GapBucket[], i: number): string {
  const upper = buckets[i]?.upToFraction;
  const lower = i === 0 ? null : buckets[i - 1]?.upToFraction;
  const p = (f: string) => pct(new Dec(f), 0);
  if (!upper) return lower ? `over ${p(lower)}` : "any";
  return lower ? `${p(lower)} to ${p(upper)}` : `up to ${p(upper)}`;
}

/** Reopen-only notional by the gap its liquidation needs; nearest first, darkest. */
function GapBar({ buckets }: { buckets: readonly GapBucket[] }) {
  const total = buckets.reduce((sum, b) => sum.plus(b.notionalUsd), new Dec(0));
  if (total.isZero()) return null;
  const W = 600;
  let x = 0;
  return (
    <figure className="gap-figure">
      <svg
        viewBox={`0 0 ${W} 22`}
        className="gap-bar"
        role="img"
        aria-label="Notional liquidatable at the reopen only, by the gap needed"
      >
        {buckets.map((b, i) => {
          const w = Number(new Dec(b.notionalUsd).div(total)) * W;
          const at = x;
          x += w;
          if (w <= 0) return null;
          return (
            <rect
              key={i}
              className={`gap-seg g${i}`}
              x={at}
              y={0}
              width={Math.max(w - 2, 1)}
              height={22}
              rx={4}
            >
              <title>
                {`Gap ${bucketName(buckets, i)}: ${b.positions} positions, ${usdShort(new Dec(b.notionalUsd))}`}
              </title>
            </rect>
          );
        })}
      </svg>
      <figcaption>
        <ul className="gap-legend">
          {buckets.map((b, i) => (
            <li key={i}>
              <span className={`swatch g${i}`} aria-hidden="true" />
              Gap {bucketName(buckets, i)}:{" "}
              <span className="num">
                {b.positions} {b.positions === 1 ? "position" : "positions"},{" "}
                {usdShort(new Dec(b.notionalUsd))}
              </span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}

export function ExchangeCard() {
  const scan = EXCHANGE_SCAN;
  const s = scan.summary;
  const during = s.exposure.EXPOSED_DURING_CLOSURE;
  const reopen = s.exposure.EXPOSED_AT_REOPEN_ONLY;
  const breached = s.exposure.ALREADY_LIQUIDATABLE;
  const none = s.exposure.NOT_LIQUIDATABLE_BY_PRICE;
  const r = s.replay;
  const belowMaintenance = (tiers: typeof r.worstDuring) => r.accounts - tiers.healthy;
  const replayHits = Math.max(belowMaintenance(r.worstDuring), belowMaintenance(r.worstAtReopen));
  const when = new Date(scan.scannedAt);

  return (
    <section className="card">
      <p className="eyebrow">
        <b>03</b> Across Phoenix · every active trader, {shortDate(when)} <Label kind="RECORDED" />{" "}
        <Label kind="MODELLED" />
      </p>
      <p className="lede">
        <strong className="num">{s.accounts}</strong> margin accounts held{" "}
        <strong className="num">{usdShort(new Dec(s.notionalUsd))}</strong> of stock perps.{" "}
        {during.positions === 0 ? (
          <>
            No position could be liquidated while the market was closed: the bounds reached none of
            their liquidation prices.{" "}
          </>
        ) : (
          <>
            <strong className="num">{during.positions}</strong> positions (
            {usdShort(new Dec(during.notionalUsd))}) could be liquidated while closed.{" "}
          </>
        )}
        <strong className="num">{usdShort(new Dec(reopen.notionalUsd))}</strong> in{" "}
        {reopen.positions} positions could be liquidated only at the reopen, if the stock gapped far
        enough.
        {breached.positions > 0
          ? ` ${breached.positions} were already past their liquidation price.`
          : ""}
      </p>

      <p className="small muted" style={{ marginBottom: 6 }}>
        How far each of those stocks would have to gap from its last real price to reach the
        liquidation price. The nearest needed{" "}
        <span className="num">
          {s.nearestGapFraction ? pct(new Dec(s.nearestGapFraction), 1) : "n/a"}
        </span>
        .
      </p>
      <GapBar buckets={s.gapNeeded} />

      <div className="facts" style={{ marginTop: 16 }}>
        <div className="fact">
          <div className="k">
            Every stock at its worst bound at once <Label kind="MODELLED" />
          </div>
          <div className="v">
            {s.stress.fails} of {s.accounts}
          </div>
          <div className="n">accounts would fall to liquidation</div>
        </div>
        <div className="fact">
          <div className="k">
            Past closures replayed <Label kind="HISTORICAL" />
          </div>
          <div className="v">
            {replayHits} of {r.accounts}
          </div>
          <div className="n">
            accounts would have dropped below maintenance in any of {r.minSample} to {r.maxSample}{" "}
            past closures
          </div>
        </div>
        <div className="fact">
          <div className="k">
            No liquidation price <Label kind="RECORDED" />
          </div>
          <div className="v">{usdShort(new Dec(none.notionalUsd))}</div>
          <div className="n">{none.positions} positions Phoenix gives no liquidation price</div>
        </div>
        <div className="fact">
          <div className="k">
            Phoenix open interest <Label kind="RECORDED" />
          </div>
          <div className="v">{usdShort(new Dec(s.openInterestUsd))}</div>
          <div className="n">
            the scan found {usdShort(new Dec(s.largerSideNotionalUsd))} of it (the larger side of
            each market)
          </div>
        </div>
      </div>

      <p style={{ margin: "16px 0 0" }}>
        <strong>Checked against Phoenix.</strong> On these real accounts, Preflyt&apos;s margin
        model gave the same liquidation price as Phoenix, within 0.1%, for{" "}
        <span className="num">
          {scan.agreement.liquidation.withinTenthPct} of {scan.agreement.liquidation.compared}
        </span>{" "}
        positions in accounts without resting orders, and{" "}
        <span className="num">
          {scan.agreement.liquidationWithOrders.withinTenthPct} of{" "}
          {scan.agreement.liquidationWithOrders.compared}
        </span>{" "}
        with them. Phoenix&apos;s maintenance and backstop margin matched its published rules on{" "}
        <span className="num">
          {scan.agreement.backstop.withinTenthPct} of {scan.agreement.backstop.compared}
        </span>{" "}
        positions. Repeated on {shortDate(new Date(TRADING_DAY_SCAN.scannedAt))}, while the market
        was open:{" "}
        <span className="num">
          {TRADING_DAY_SCAN.agreement.liquidation.withinTenthPct} of{" "}
          {TRADING_DAY_SCAN.agreement.liquidation.compared}
        </span>{" "}
        and{" "}
        <span className="num">
          {TRADING_DAY_SCAN.agreement.backstop.withinTenthPct} of{" "}
          {TRADING_DAY_SCAN.agreement.backstop.compared}
        </span>
        {TRADING_DAY_SCAN.agreement.liquidationWithOrdersAggregate ? (
          <>
            ; with resting orders, under Phoenix&apos;s own order-aware rule,{" "}
            <span className="num">
              {TRADING_DAY_SCAN.agreement.liquidationWithOrdersAggregate.withinTenthPct} of{" "}
              {TRADING_DAY_SCAN.agreement.liquidationWithOrdersAggregate.compared}
            </span>
          </>
        ) : null}
        . <Label kind="RECORDED" /> <Label kind="MODELLED" /> <a href={CHECK_URL}>The check</a>.
      </p>

      <p className="small muted" style={{ margin: "14px 0 0" }}>
        Read from Solana and Phoenix&apos;s public API at slot {scan.slot.toLocaleString("en-US")}:{" "}
        {scan.traderAccountsIndexed} trader accounts in Phoenix&apos;s on-chain index, belonging to{" "}
        {scan.traderOwners} owners, all {scan.traderStatesRead} read. Totals only; no address is
        kept.{" "}
        {r.noHistory > 0
          ? `${r.noHistory} accounts hold a market no past closure priced in full and are not replayed; `
          : ""}
        {r.thinHistory > 0
          ? `${r.thinHistory} were replayed over fewer than ${THIN_HISTORY} closures. `
          : ""}
        A replay applies past moves to today&apos;s positions; it is not a forecast.{" "}
        <a href={SCRIPT_URL}>How the scan works</a>.
      </p>
    </section>
  );
}
