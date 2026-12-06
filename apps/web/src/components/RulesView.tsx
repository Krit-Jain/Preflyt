import holidays from "../../../../fixtures/reference/nyse-holidays.json";
import { calendarIdOf, type MarketSnapshot } from "../data/source.js";
import { boardRows } from "../model/board.js";
import type { ItemStatus } from "../model/checklist.js";
import { pct } from "../model/format.js";
import { checkHolidays, type HolidayStatus } from "../model/rules.js";
import { Label } from "./Label.js";
import { StatusMark } from "./Verdict.js";

interface Props {
  readonly snapshot: MarketSnapshot;
  readonly at: Date;
  readonly onOpen: (symbol: string) => void;
}

const HOLIDAY: Record<HolidayStatus, { status: ItemStatus; word: string }> = {
  listed: { status: "pass", word: "In Phoenix's calendar" },
  missing: { status: "fail", word: "Not in Phoenix's calendar" },
  different: { status: "caution", word: "Listed differently" },
};

/** Days of holidays to compare: about a quarter ahead. */
const HORIZON_DAYS = 120;

const DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** Phoenix's published rules and calendar, checked against its live data and the exchange. */
export function RulesView({ snapshot, at, onOpen }: Props) {
  const rows = boardRows(snapshot, at);
  const live = rows.filter((r) => r.boundSource === "venue-band");
  const differing = live.filter((r) => r.boundDiffers);
  const first = snapshot.markets[0];
  const calendar = first ? snapshot.calendars.get(calendarIdOf(first))?.document : undefined;
  const checks = calendar ? checkHolidays(calendar, holidays, at, HORIZON_DAYS) : [];
  const missing = checks.filter((c) => c.status !== "listed");

  return (
    <>
      <section className="card">
        <p className="eyebrow">
          <b>01</b> Closed-market bounds vs. Phoenix&apos;s documented rule{" "}
          <Label kind={snapshot.mode} />
        </p>
        <p className="lede" style={{ marginTop: 0 }}>
          {live.length === 0
            ? "The market is open, so Phoenix publishes no live bounds to compare. This check runs while the market is closed."
            : `${String(live.length - differing.length)} of ${String(live.length)} markets use the documented bound, 1 / maximum leverage.`}
        </p>
        {differing.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Market</th>
                <th className="r">Max leverage</th>
                <th className="r">Documented bound</th>
                <th className="r">Live bound</th>
              </tr>
            </thead>
            <tbody>
              {differing.map((r) => (
                <tr key={r.symbol} className="clickable" onClick={() => onOpen(r.symbol)}>
                  <td>
                    <StatusMark status="caution" /> <strong>{r.symbol}</strong>{" "}
                    <span className="small muted">{r.name}</span>
                  </td>
                  <td className="r num">{r.documentedFraction.pow(-1).toFixed(0)}x</td>
                  <td className="r num">±{pct(r.documentedFraction)}</td>
                  <td className="r num">±{pct(r.boundFraction)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="small muted" style={{ marginBottom: 0 }}>
          A wider live bound lets the closed-market mark travel further than the documentation says,
          so a position the documented rule calls reopen-only can be liquidated while the market is
          closed. Preflyt always uses the live bound when Phoenix publishes one.
        </p>
      </section>

      <section className="card">
        <p className="eyebrow">
          <b>02</b> Holidays: Phoenix&apos;s calendar vs. NYSE <Label kind={snapshot.mode} />{" "}
          <Label kind="RECORDED" />
        </p>
        <p className="lede" style={{ marginTop: 0 }}>
          {checks.length === 0
            ? `No NYSE holidays or early closes in the next ${String(HORIZON_DAYS)} days.`
            : missing.length === 0
              ? `All ${String(checks.length)} NYSE holidays and early closes in the next ${String(HORIZON_DAYS)} days are in Phoenix's calendar.`
              : `${String(missing.length)} of ${String(checks.length)} NYSE holidays and early closes in the next ${String(HORIZON_DAYS)} days are not in Phoenix's calendar as published.`}
        </p>
        <ul className="checklist" aria-label="Holiday checks">
          {checks.map((c) => (
            <li key={c.date}>
              <div className="check-row">
                <StatusMark status={HOLIDAY[c.status].status} />
                <span className="title">{DAY.format(new Date(`${c.date}T12:00:00Z`))}</span>
                <span className="small muted">
                  {c.name}
                  {c.kind === "early-close" ? " (early close, 13:00 ET)" : " (market closed)"}
                </span>
                <span className="word">{HOLIDAY[c.status].word}</span>
              </div>
            </li>
          ))}
        </ul>
        <p className="small muted" style={{ marginBottom: 0 }}>
          A holiday missing from the calendar would be treated as a normal session: no closed-market
          bounds, while the stock exchange that sets the external price is shut. Phoenix may add
          these dates before they arrive. NYSE schedule from{" "}
          <a href={holidays.source.url} rel="noreferrer">
            nyse.com
          </a>
          , retrieved {holidays.source.retrievedAt}.
        </p>
      </section>
    </>
  );
}
