import { useEffect, useState } from "react";
import type { MarketSnapshot } from "../data/source.js";
import { loadAllClosureDatasets } from "../data/history.js";
import { boardRows, weekendTrack, type BoardRow, type WeekendTrack } from "../model/board.js";
import type { ClosureDataset } from "../model/history.js";
import { pct, usd } from "../model/format.js";
import { Dec } from "@preflyt/engine";
import { IMPACT } from "../data/impact.js";
import { pricePull, type PricePull } from "../model/pull.js";
import { ExchangeCard } from "./ExchangeCard.js";
import { Label } from "./Label.js";
import { useAllBooks } from "./useAllBooks.js";

interface Props {
  readonly snapshot: MarketSnapshot;
  readonly at: Date;
  readonly onOpen: (symbol: string) => void;
}

function BoundBar({ row }: { row: BoardRow }) {
  // −bound on the left, +bound on the right; the marker is Phoenix's price now.
  const x = Math.max(0, Math.min(1, (Number(row.moveFraction.div(row.boundFraction)) + 1) / 2));
  const pinned = row.boundUse.gte("0.9");
  return (
    <svg
      className="bound-bar"
      viewBox="0 0 100 12"
      role="img"
      aria-label={`${pct(row.boundUse)} of the bound used`}
    >
      <rect x="0" y="4" width="100" height="4" rx="2" className="track" />
      <line x1="50" x2="50" y1="1" y2="11" className="centre" />
      <circle cx={x * 100} cy="6" r="3.2" className={pinned ? "dot pinned" : "dot"} />
    </svg>
  );
}

// Pulls under 0.05% are within a few ticks of the price: shown as no pull.
const STILL = new Dec("0.0005");

function boundedPull(pull: PricePull): Dec {
  return pull.boundedTargetUsd.div(pull.oracleUsd).minus(1);
}

function PullCell({ pull }: { pull: PricePull | undefined }) {
  if (!pull) return <span className="faint">…</span>;
  const f = boundedPull(pull);
  return (
    <span title={`Pulled toward ${usd(pull.boundedTargetUsd)} by Phoenix's impact pricing`}>
      {f.abs().lt(STILL) ? "–" : `${f.gt(0) ? "↑ +" : "↓ "}${pct(f)}`}
      {pull.thinSide && (
        <span className="flag" title="A side of the book cannot fill the trade that sets the price">
          {pull.thinSide === "both" ? "empty" : `no ${pull.thinSide}`}
        </span>
      )}
    </span>
  );
}

function sum(tracks: readonly WeekendTrack[]): WeekendTrack {
  return tracks.reduce(
    (a, t) => ({
      sampleSize: a.sampleSize + t.sampleSize,
      closerToWeekend: a.closerToWeekend + t.closerToWeekend,
      nearWeekend: a.nearWeekend + t.nearWeekend,
      nearFriday: a.nearFriday + t.nearFriday,
    }),
    { sampleSize: 0, closerToWeekend: 0, nearWeekend: 0, nearFriday: 0 },
  );
}

/** Every Phoenix stock perp at once: where its price sits inside the closed-market bounds. */
export function BoardView({ snapshot, at, onOpen }: Props) {
  const [datasets, setDatasets] = useState<ClosureDataset[] | null>(null);
  useEffect(() => {
    let current = true;
    void loadAllClosureDatasets().then((d) => current && setDatasets(d));
    return () => {
      current = false;
    };
  }, []);

  const rows = boardRows(snapshot, at).sort((a, b) => b.boundUse.comparedTo(a.boundUse));
  const closed = rows.some((r) => r.boundSource === "venue-band");
  const tracks = new Map(datasets?.map((d) => [d.symbol, weekendTrack(d)]));
  const total = sum([...tracks.values()]);
  const mode = snapshot.mode;
  const [readBooks, setReadBooks] = useState(false);
  const recorded = snapshot.books;
  const canReadBooks = closed && (mode === "LIVE" || recorded !== undefined);
  const live = useAllBooks(
    rows.map((r) => r.symbol),
    readBooks && closed && mode === "LIVE",
  );
  const all = recorded
    ? { books: recorded, done: recorded.size, total: rows.length, running: false }
    : live;
  const showBooks = canReadBooks && (readBooks || recorded !== undefined);
  const pulls = new Map<string, PricePull>();
  for (const r of rows) {
    const book = all.books.get(r.symbol);
    const oracle = snapshot.stats.get(r.symbol)?.oracle_price;
    if (!book || oracle === undefined) continue;
    const band = {
      minUsd: r.referenceUsd.times(new Dec(1).minus(r.boundFraction)),
      maxUsd: r.referenceUsd.times(new Dec(1).plus(r.boundFraction)),
    };
    pulls.set(r.symbol, pricePull(book, new Dec(oracle), band, IMPACT, []));
  }
  const pulled = [...pulls.values()];
  const upCount = pulled.filter((p) => boundedPull(p).gt(STILL)).length;
  const downCount = pulled.filter((p) => boundedPull(p).lt(STILL.neg())).length;
  const thinCount = pulled.filter((p) => p.thinSide !== null).length;
  const notional = IMPACT.notionalUsd.toLocaleString("en-US");

  return (
    <>
      <section className="card">
        <p className="eyebrow">
          <b>01</b> Phoenix&apos;s weekend price <Label kind="HISTORICAL" />
        </p>
        {total.sampleSize > 0 ? (
          <p className="lede">
            In <strong className="num">{total.closerToWeekend}</strong> of{" "}
            <strong className="num">{total.sampleSize}</strong> past closures, the stock reopened
            closer to Phoenix&apos;s last closed-market price than to its last real-market price. It
            reopened within 0.5% of Phoenix&apos;s price{" "}
            <strong className="num">{total.nearWeekend}</strong> times, and within 0.5% of the last
            real price <strong className="num">{total.nearFriday}</strong> times.
          </p>
        ) : (
          <p className="muted">Loading Phoenix&apos;s closure history…</p>
        )}
        <p className="small muted" style={{ margin: 0 }}>
          While the stock market is closed, Phoenix&apos;s own order book keeps pricing each stock
          inside its bounds. These counts describe past closures; they are not a forecast of the
          next reopen.
        </p>
      </section>

      <section className="card">
        <p className="eyebrow">
          <b>02</b> {closed ? "This closure" : "If the market closed now"} · all{" "}
          {String(rows.length)} stock perps <Label kind={mode} />
        </p>
        <p className="small muted" style={{ marginTop: 0 }}>
          {closed
            ? "Each stock's price on Phoenix against its last real-market price, inside the bounds the mark cannot leave until the reopen. Sorted by how much of the bound is used. Choose a row to check a position."
            : "The market is open, so prices follow the real market. Bounds shown are Phoenix's documented rule around today's price."}
        </p>
        {canReadBooks && (
          <div className="books-bar">
            {!showBooks ? (
              <button className="btn" type="button" onClick={() => setReadBooks(true)}>
                Read all {rows.length} order books (about a minute)
              </button>
            ) : (
              <p className="small" style={{ margin: 0 }} aria-live="polite">
                {all.running ? `Reading order books: ${all.done} of ${all.total}. ` : ""}
                Phoenix&apos;s books are pulling <strong className="num">{upCount}</strong> up and{" "}
                <strong className="num">{downCount}</strong> down by more than 0.05%
                {thinCount > 0
                  ? `; ${thinCount} have a side too thin for the $${notional} trade that sets the price`
                  : ""}
                . <Label kind={mode} /> <Label kind="MODELLED" />
              </p>
            )}
          </div>
        )}
        <div className="table-scroll">
          <table className="board">
            <thead>
              <tr>
                <th>Market</th>
                <th className="r">Last real</th>
                <th className="r">Phoenix now</th>
                <th className="r">Move</th>
                <th>Inside the bounds</th>
                <th className="r">Bound</th>
                {showBooks && (
                  <th className="r">
                    Book pull <Label kind="MODELLED" />
                  </th>
                )}
                <th className="r">
                  Reopened nearer Phoenix <Label kind="HISTORICAL" />
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const t = tracks.get(r.symbol);
                return (
                  <tr
                    key={r.symbol}
                    className="clickable"
                    tabIndex={0}
                    onClick={() => onOpen(r.symbol)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpen(r.symbol);
                      }
                    }}
                  >
                    <td>
                      <strong>{r.symbol}</strong> <span className="small muted">{r.name}</span>
                    </td>
                    <td className="r num">{usd(r.referenceUsd)}</td>
                    <td className="r num">{usd(r.markUsd)}</td>
                    <td className="r num">
                      {r.moveFraction.gte(0) ? "+" : ""}
                      {pct(r.moveFraction)}
                    </td>
                    <td>
                      <BoundBar row={r} />
                    </td>
                    <td className="r num">
                      ±{pct(r.boundFraction)}
                      {r.boundDiffers && (
                        <span
                          className="flag"
                          title="Phoenix's documented rule gives a different bound"
                        >
                          docs ±{pct(r.documentedFraction)}
                        </span>
                      )}
                    </td>
                    {showBooks && (
                      <td className="r num">
                        <PullCell pull={pulls.get(r.symbol)} />
                      </td>
                    )}
                    <td className="r num">
                      {t && t.sampleSize > 0
                        ? `${String(t.closerToWeekend)} of ${String(t.sampleSize)}`
                        : "–"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <ExchangeCard />
    </>
  );
}
