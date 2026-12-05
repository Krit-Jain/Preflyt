import { closedPeriodFor, closedPeriodsBetween, type SessionCalendar } from "@preflyt/engine";

export interface TimelineEntry {
  readonly startUtc: Date;
  readonly reopenUtc: Date;
  readonly durationMs: number;
  readonly isCurrent: boolean;
  /** Holiday or early-close dates that shape this period, from Phoenix's calendar overrides. */
  readonly overrideDates: readonly string[];
  /** Starts after the last holiday Phoenix's calendar lists, so a holiday may be missing. */
  readonly beyondListedHolidays: boolean;
}

const DAY_MS = 86_400_000;

/** The latest date the calendar has an override for, as a local YYYY-MM-DD; null if none. */
export function lastListedOverride(calendar: SessionCalendar): string | null {
  return Object.keys(calendar.dateOverrides).sort().at(-1) ?? null;
}

const localDate = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

/** The current closed period, if any, then every closed period starting within `days`. */
export function upcomingClosures(
  calendar: SessionCalendar,
  at: Date,
  days: number,
): TimelineEntry[] {
  const current = closedPeriodFor(calendar, at);
  const later = closedPeriodsBetween(calendar, at, new Date(at.getTime() + days * DAY_MS));
  const all = current.isCurrent ? [current, ...later] : later;
  const lastListed = lastListedOverride(calendar);
  return all.map((p) => ({
    startUtc: p.startUtc,
    reopenUtc: p.reopenUtc,
    durationMs: p.durationMs,
    isCurrent: p.isCurrent,
    overrideDates: p.overrideDates,
    beyondListedHolidays:
      lastListed === null || localDate(p.startUtc, calendar.timeZone) > lastListed,
  }));
}
