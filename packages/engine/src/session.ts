import { DateTime } from "luxon";

/**
 * Market sessions from a venue calendar. A calendar lists, for each weekday,
 * named session windows in local wall-clock time; date overrides replace a
 * whole day (holidays, early closes). Sessions listed in `closedSessions`
 * are the venue's internally priced, bounded periods; every other named
 * session takes external prices.
 */

export type Weekday = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";

/** Wall-clock window, "HH:MM:SS". An end of "00:00:00" means the end of the day. */
export interface SessionWindow {
  readonly start: string;
  readonly end: string;
}

/** Session name to its windows for one day. */
export type DaySchedule = Readonly<Record<string, readonly SessionWindow[]>>;

export interface SessionCalendar {
  readonly id: string;
  /** IANA zone the windows are written in. */
  readonly timeZone: string;
  readonly closedSessions: readonly string[];
  readonly weeklySchedule: Readonly<Record<Weekday, DaySchedule>>;
  /** ISO date (local to `timeZone`) to a schedule that replaces that whole day. */
  readonly dateOverrides: Readonly<Record<string, DaySchedule>>;
}

export type Regime = "EXTERNAL" | "CLOSED" | "UNSCHEDULED";

export interface RegimeState {
  readonly regime: Regime;
  /** The calendar's session name at that instant, or null when unscheduled. */
  readonly session: string | null;
  /** Start of the uninterrupted period of this regime. */
  readonly sinceUtc: Date;
  /** End of that period: the next regime change. */
  readonly untilUtc: Date;
}

export interface ClosedPeriod {
  readonly startUtc: Date;
  readonly reopenUtc: Date;
  readonly durationMs: number;
  /** True when the given instant falls inside this period. */
  readonly isCurrent: boolean;
  /** Local dates in the period whose schedule came from an override (holidays, early closes). */
  readonly overrideDates: readonly string[];
}

interface Interval {
  readonly startMs: number;
  readonly endMs: number;
  readonly session: string | null;
  readonly regime: Regime;
  readonly overrideDate: string | null;
}

const WEEKDAYS: readonly Weekday[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// Far enough to span any closed period (the longest holiday closures are a few days).
const SEARCH_DAYS = 14;

function parseClock(clock: string): { hour: number; minute: number; second: number } {
  const match = /^(\d{2}):(\d{2}):(\d{2})$/.exec(clock);
  if (!match) throw new RangeError(`Invalid session time: ${clock}`);
  return { hour: Number(match[1]), minute: Number(match[2]), second: Number(match[3]) };
}

function dayIntervals(calendar: SessionCalendar, day: DateTime): Interval[] {
  const isoDate = day.toISODate() ?? "";
  const override = calendar.dateOverrides[isoDate];
  const weekday = WEEKDAYS[day.weekday - 1] as Weekday;
  const schedule = override ?? calendar.weeklySchedule[weekday] ?? {};

  return Object.entries(schedule).flatMap(([session, windows]) =>
    windows.map((window) => {
      const start = day.set(parseClock(window.start));
      const endClock = parseClock(window.end);
      const isEndOfDay = endClock.hour === 0 && endClock.minute === 0 && endClock.second === 0;
      const end = isEndOfDay ? day.plus({ days: 1 }).startOf("day") : day.set(endClock);
      const regime: Regime = calendar.closedSessions.includes(session) ? "CLOSED" : "EXTERNAL";
      return {
        startMs: start.toMillis(),
        endMs: end.toMillis(),
        session,
        regime,
        overrideDate: override ? isoDate : null,
      };
    }),
  );
}

/** Every scheduled interval for local days around `at`, sorted, with gaps filled as UNSCHEDULED. */
function intervalsAround(calendar: SessionCalendar, at: Date): Interval[] {
  const anchor = DateTime.fromJSDate(at, { zone: calendar.timeZone }).startOf("day");
  if (!anchor.isValid) throw new RangeError(`Invalid time zone: ${calendar.timeZone}`);

  const scheduled: Interval[] = [];
  for (let offset = -SEARCH_DAYS; offset <= SEARCH_DAYS; offset += 1) {
    scheduled.push(...dayIntervals(calendar, anchor.plus({ days: offset })));
  }
  scheduled.sort((a, b) => a.startMs - b.startMs);

  const filled: Interval[] = [];
  for (const interval of scheduled) {
    const previous = filled.at(-1);
    if (previous && interval.startMs > previous.endMs) {
      filled.push({
        startMs: previous.endMs,
        endMs: interval.startMs,
        session: null,
        regime: "UNSCHEDULED",
        overrideDate: null,
      });
    }
    filled.push(interval);
  }
  return filled;
}

function indexAt(intervals: readonly Interval[], atMs: number): number {
  return intervals.findIndex((i) => i.startMs <= atMs && atMs < i.endMs);
}

/** Bounds of the run of same-regime intervals around `index`. */
function regimeRun(intervals: readonly Interval[], index: number): { first: number; last: number } {
  const regime = intervals[index]?.regime;
  let first = index;
  let last = index;
  while (first > 0 && intervals[first - 1]?.regime === regime) first -= 1;
  while (last < intervals.length - 1 && intervals[last + 1]?.regime === regime) last += 1;
  return { first, last };
}

function edge(intervals: readonly Interval[], index: number, side: "start" | "end"): number {
  const interval = intervals[index];
  if (!interval) throw new RangeError("Interval index out of range");
  return side === "start" ? interval.startMs : interval.endMs;
}

export function regimeAt(calendar: SessionCalendar, at: Date): RegimeState {
  const intervals = intervalsAround(calendar, at);
  const index = indexAt(intervals, at.getTime());
  if (index === -1) throw new RangeError("Calendar has no schedule around this time");
  const { first, last } = regimeRun(intervals, index);
  return {
    regime: intervals[index]?.regime ?? "UNSCHEDULED",
    session: intervals[index]?.session ?? null,
    sinceUtc: new Date(edge(intervals, first, "start")),
    untilUtc: new Date(edge(intervals, last, "end")),
  };
}

/** The closed period containing `at`, or else the next one to start after it. */
export function closedPeriodFor(calendar: SessionCalendar, at: Date): ClosedPeriod {
  const intervals = intervalsAround(calendar, at);
  const atMs = at.getTime();
  const current = indexAt(intervals, atMs);
  const isCurrent = intervals[current]?.regime === "CLOSED";
  const start = isCurrent
    ? current
    : intervals.findIndex((i) => i.regime === "CLOSED" && i.startMs > atMs);
  if (start === -1) throw new RangeError("No closed period within the calendar search window");

  const { first, last } = regimeRun(intervals, start);
  const startMs = edge(intervals, first, "start");
  const reopenMs = edge(intervals, last, "end");
  const overrideDates = [
    ...new Set(
      intervals.slice(first, last + 1).flatMap((i) => (i.overrideDate ? [i.overrideDate] : [])),
    ),
  ].sort();

  return {
    startUtc: new Date(startMs),
    reopenUtc: new Date(reopenMs),
    durationMs: reopenMs - startMs,
    isCurrent,
    overrideDates,
  };
}

/** Closed periods that start at or after `from` and have reopened by `to`, in order. */
export function closedPeriodsBetween(
  calendar: SessionCalendar,
  from: Date,
  to: Date,
): ClosedPeriod[] {
  const periods: ClosedPeriod[] = [];
  let cursor = from;
  while (cursor.getTime() < to.getTime()) {
    const period = closedPeriodFor(calendar, cursor);
    if (period.reopenUtc.getTime() > to.getTime()) break;
    if (period.startUtc.getTime() >= from.getTime()) periods.push({ ...period, isCurrent: false });
    cursor = new Date(period.reopenUtc.getTime() + 1);
  }
  return periods;
}
