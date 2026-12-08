import type { SessionCalendar } from "@preflyt/engine";
import type { DataMode } from "../data/source.js";
import { etTime } from "../model/format.js";
import type { HolidayCheck } from "../model/rules.js";
import { lastListedOverride, upcomingClosures } from "../model/timeline.js";
import { Label } from "./Label.js";

/** Upcoming closed periods from Phoenix's own calendar, holidays included. */
export function Timeline({
  calendar,
  now,
  mode,
  unlisted,
}: {
  calendar: SessionCalendar;
  now: Date;
  mode: DataMode;
  /** NYSE holidays and early closes in the same weeks that Phoenix's calendar does not list. */
  unlisted: readonly HolidayCheck[];
}) {
  const entries = upcomingClosures(calendar, now, 35);
  const longest = Math.max(...entries.map((e) => e.durationMs));
  const lastListed = lastListedOverride(calendar);
  return (
    <section className="card" id="timeline" aria-labelledby="timeline-title">
      <p className="eyebrow">
        <b>06</b> Upcoming closures
        <Label kind={mode} />
      </p>
      <h2 id="timeline-title">Hours without real-market prices</h2>
      <p className="lede">
        From Phoenix&apos;s calendar: real prices Sunday 20:00 to Friday 20:00 ET, except holidays.
        {lastListed && ` Holidays are listed up to ${lastListed}.`}
      </p>
      <ol className="timeline">
        {entries.map((e) => (
          <li key={e.startUtc.toISOString()}>
            <div className="len">
              {Math.round(e.durationMs / 3_600_000)} h
              {e.isCurrent && (
                <div className="small" style={{ fontFamily: "var(--sans)" }}>
                  now
                </div>
              )}
            </div>
            <div>
              <div className="small">
                {etTime(e.startUtc)} → {etTime(e.reopenUtc)}
              </div>
              <div
                className={`bar${e.isCurrent ? " now" : ""}`}
                style={{ width: `${(e.durationMs / longest) * 100}%` }}
                aria-hidden="true"
              />
              {e.overrideDates.length > 0 && (
                <div className="small muted">
                  Holiday or early close: {e.overrideDates.join(", ")}
                </div>
              )}
              {e.beyondListedHolidays && (
                <div className="small faint">
                  Beyond Phoenix&apos;s listed holidays; may change.
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {unlisted.length > 0 && (
        <p className="small" style={{ margin: "14px 0 0" }}>
          <Label kind="RECORDED" /> NYSE{" "}
          {unlisted
            .map(
              (h) =>
                `${h.kind === "closed" ? "is closed" : "closes early"} on ${h.date} (${h.name})`,
            )
            .join(", and ")}
          , which Phoenix&apos;s calendar does not list yet. If Phoenix adds{" "}
          {unlisted.length > 1 ? "them" : "it"}, the closure around{" "}
          {unlisted.length > 1 ? "them" : "it"} will be longer than shown here.
        </p>
      )}
    </section>
  );
}
