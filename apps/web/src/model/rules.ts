import type { CalendarDocument } from "@preflyt/adapters";

/** An exchange's published holiday schedule (fixtures/reference/nyse-holidays.json). */
export interface ExchangeHolidays {
  readonly source: { readonly url: string; readonly retrievedAt: string };
  readonly closed: readonly { readonly date: string; readonly name: string }[];
  readonly earlyClose: readonly { readonly date: string; readonly name: string }[];
}

export type HolidayStatus = "listed" | "missing" | "different";

export interface HolidayCheck {
  readonly date: string;
  readonly name: string;
  readonly kind: "closed" | "early-close";
  readonly status: HolidayStatus;
}

/** The exchange's early close, as NYSE publishes it. */
const EARLY_CLOSE_END = "13:00:00";
const DAY_MS = 86_400_000;

function etDate(at: Date): string {
  // en-CA formats as YYYY-MM-DD, the calendar's own key format.
  return at.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/**
 * Compares Phoenix's calendar with the exchange's published holidays from `from`
 * for `days` days. A closed day is listed when Phoenix overrides it with no
 * regular session; an early close when the regular session ends at 13:00 ET.
 */
export function checkHolidays(
  calendar: CalendarDocument,
  holidays: ExchangeHolidays,
  from: Date,
  days: number,
): HolidayCheck[] {
  const first = etDate(from);
  const last = etDate(new Date(from.getTime() + days * DAY_MS));
  const inRange = (date: string) => date >= first && date <= last;
  const overrides = calendar.date_overrides;

  const closed = holidays.closed
    .filter((h) => inRange(h.date))
    .map((h): HolidayCheck => {
      const day = overrides[h.date];
      const status: HolidayStatus = !day ? "missing" : day["CASH_SESSION"] ? "different" : "listed";
      return { date: h.date, name: h.name, kind: "closed", status };
    });
  const early = holidays.earlyClose
    .filter((h) => inRange(h.date))
    .map((h): HolidayCheck => {
      const cash = overrides[h.date]?.["CASH_SESSION"];
      const status: HolidayStatus = !overrides[h.date]
        ? "missing"
        : cash?.some((w) => w.end === EARLY_CLOSE_END)
          ? "listed"
          : "different";
      return { date: h.date, name: h.name, kind: "early-close", status };
    });
  return [...closed, ...early].sort((a, b) => a.date.localeCompare(b.date));
}
