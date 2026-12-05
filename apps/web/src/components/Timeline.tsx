import type { SessionCalendar } from "@preflyt/engine";
import type { DataMode } from "../data/source.js";
import { duration, etTime } from "../model/format.js";
import { lastListedOverride, upcomingClosures } from "../model/timeline.js";
import { Label } from "./Label.js";

/** Upcoming closed periods from Phoenix's own calendar, holidays included. */
export function Timeline({
  calendar,
  now,
  mode,
}: {
  calendar: SessionCalendar;
  now: Date;
  mode: DataMode;
}) {
  const entries = upcomingClosures(calendar, now, 35);
  const longest = Math.max(...entries.map((e) => e.durationMs));
  const lastListed = lastListedOverride(calendar);
  return (
    <section className="panel" aria-labelledby="timeline-title">
      <h2 id="timeline-title">
        When the market is closed
        <Label kind={mode} />
      </h2>
      <p className="sub">
        Phoenix&apos;s calendar: external prices from Sunday 20:00 to Friday 20:00 ET, except
        holidays. Outside those hours the bounds apply.
        {lastListed && ` Holidays are listed up to ${lastListed}.`}
      </p>
      <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }}>
        {entries.map((e) => (
          <li key={e.startUtc.toISOString()}>
            <div className="small">
              <strong className="num">{duration(e.durationMs)}</strong>
              {e.isCurrent && <strong> · now</strong>}
            </div>
            <div className="small muted">
              {etTime(e.startUtc)} to {etTime(e.reopenUtc)}
            </div>
            <div
              aria-hidden="true"
              style={{
                height: 6,
                marginTop: 4,
                borderRadius: 3,
                background: e.isCurrent ? "var(--accent)" : "var(--text-3)",
                width: `${(e.durationMs / longest) * 100}%`,
              }}
            />
            {e.overrideDates.length > 0 && (
              <div className="small muted">
                Holiday or early close: {e.overrideDates.join(", ")}
              </div>
            )}
            {e.beyondListedHolidays && (
              <div className="small muted">Beyond Phoenix&apos;s listed holidays; may change.</div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
