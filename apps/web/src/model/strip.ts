import { regimeAt, type Regime, type SessionCalendar } from "@preflyt/engine";

export interface StripSegment {
  readonly startUtc: Date;
  readonly endUtc: Date;
  readonly regime: Regime;
}

/** Consecutive regime periods between two instants, clipped to them. */
export function sessionStrip(calendar: SessionCalendar, from: Date, to: Date): StripSegment[] {
  const segments: StripSegment[] = [];
  let at = from;
  while (at.getTime() < to.getTime()) {
    const r = regimeAt(calendar, at);
    const end = r.untilUtc.getTime() < to.getTime() ? r.untilUtc : to;
    segments.push({ startUtc: at, endUtc: end, regime: r.regime });
    at = end;
  }
  return segments;
}

const HOUR_MS = 3_600_000;
const etParts = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

function etHourAndDay(date: Date): { hour: number; weekday: string; minute: number } {
  const parts = Object.fromEntries(etParts.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    hour: Number(parts["hour"]),
    minute: Number(parts["minute"]),
    weekday: parts["weekday"] ?? "",
  };
}

/** Sunday 00:00 US Eastern at or before `at`: the strip starts on the trading week. */
export function etWeekStart(at: Date): Date {
  let t = Math.floor(at.getTime() / HOUR_MS) * HOUR_MS;
  for (let i = 0; i < 24 * 8; i += 1, t -= HOUR_MS) {
    const p = etHourAndDay(new Date(t));
    if (p.weekday === "Sun" && p.hour === 0 && p.minute === 0) return new Date(t);
  }
  throw new RangeError("No US Eastern week start found");
}

/** Instants of US Eastern midnight in [from, to), for day ticks. */
export function etMidnights(from: Date, to: Date): Date[] {
  const out: Date[] = [];
  for (let t = from.getTime(); t < to.getTime(); t += HOUR_MS) {
    const p = etHourAndDay(new Date(t));
    if (p.hour === 0 && p.minute === 0) out.push(new Date(t));
  }
  return out;
}
