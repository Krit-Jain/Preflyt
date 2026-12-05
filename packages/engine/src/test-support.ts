import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { DaySchedule, SessionCalendar, Weekday } from "./session.js";

const fixtureRoot = fileURLToPath(new URL("../../../fixtures/", import.meta.url));

interface PhoenixCalendarDocument {
  id: string;
  weekly_schedule: Record<Weekday, DaySchedule>;
  date_overrides: Record<string, DaySchedule>;
}

/** Test-only: Phoenix's recorded `us_equities_extended` calendar as an engine calendar. */
export function loadNvdaCalendar(): SessionCalendar {
  const response = JSON.parse(
    readFileSync(`${fixtureRoot}phoenix/2026-12-05/market-calendar-NVDA.json`, "utf8"),
  ) as { rawJson: string };
  const document = JSON.parse(response.rawJson) as PhoenixCalendarDocument;
  return {
    id: document.id,
    // Phoenix documents equity session times in ET; the zone is data, not code.
    timeZone: "America/New_York",
    closedSessions: ["INTERNAL"],
    weeklySchedule: document.weekly_schedule,
    dateOverrides: document.date_overrides,
  };
}
