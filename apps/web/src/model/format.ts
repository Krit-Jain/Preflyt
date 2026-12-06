import type { Dec } from "@preflyt/engine";

/** Display-only rounding: values stay exact decimals until this point. */
export function usd(value: Dec): string {
  const digits = value.abs().lt(10) ? 4 : 2;
  return `$${Number(value.toFixed(digits)).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  })}`;
}

/** Large totals: "$7.80M", "$41.7k"; below $1 000 as usd(). */
export function usdShort(value: Dec): string {
  const abs = value.abs();
  if (abs.gte(1_000_000)) return `$${value.div(1_000_000).toFixed(2)}M`;
  if (abs.gte(1_000)) return `$${value.div(1_000).toFixed(1)}k`;
  return usd(value);
}

export function pct(fraction: Dec, digits = 2): string {
  return `${fraction.times(100).toFixed(digits)}%`;
}

export function leverage(value: Dec): string {
  return `${value.toFixed(value.gte(10) ? 1 : 2)}x`;
}

/** "79 h" below a week: hours are what a trader counts across a closure. */
export function duration(ms: number): string {
  const hours = Math.round(ms / 3_600_000);
  return hours < 48 ? `${hours} h` : `${hours} h (${(hours / 24).toFixed(1)} days)`;
}

/** Time until an instant, coarse: "in 2 days 3 h", "in 45 min". */
export function until(target: Date, now: Date): string {
  const minutes = Math.max(0, Math.round((target.getTime() - now.getTime()) / 60_000));
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `in ${hours} h ${minutes % 60} min`;
  const days = Math.floor(hours / 24);
  return `in ${days} ${days === 1 ? "day" : "days"} ${hours % 24} h`;
}

const etFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Session times are defined in US Eastern time, so that is the primary display. */
export function etTime(date: Date): string {
  return `${etFormat.format(date)} ET`;
}

export function localTime(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

export function shortDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    day: "numeric",
    month: "short",
  }).format(date);
}
