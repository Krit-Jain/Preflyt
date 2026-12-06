import { describe, expect, it } from "vitest";
import holidays from "../../../../fixtures/reference/nyse-holidays.json";
import { loadRecordedSnapshot } from "../data/source.js";
import { checkHolidays } from "./rules.js";

const snapshot = await loadRecordedSnapshot("2026-12-05");
const calendar = snapshot.calendars.get("us_equities_extended")?.document;
if (!calendar) throw new Error("no recorded calendar");

describe("checkHolidays against NYSE's published schedule", () => {
  it("finds Phoenix's December closures listed and New Year's Day 2027 missing", () => {
    // From Sat 5 Dec 2026 (the recording) for 90 days: to 5 Mar 2027.
    const checks = checkHolidays(calendar, holidays, new Date("2026-12-05T21:00:00Z"), 90);
    expect(checks.map((c) => [c.date, c.kind, c.status])).toEqual([
      ["2026-12-24", "early-close", "listed"],
      ["2026-12-25", "closed", "listed"],
      ["2027-01-01", "closed", "missing"],
      ["2027-01-18", "closed", "missing"],
      ["2027-02-15", "closed", "missing"],
    ]);
  });

  it("confirms the past Thanksgiving closure and early close", () => {
    const checks = checkHolidays(calendar, holidays, new Date("2026-11-20T12:00:00Z"), 10);
    expect(checks.map((c) => [c.date, c.status])).toEqual([
      ["2026-11-26", "listed"],
      ["2026-11-27", "listed"],
    ]);
  });

  it("flags an override that keeps the regular session on a holiday", () => {
    const altered = {
      ...calendar,
      date_overrides: {
        ...calendar.date_overrides,
        "2026-12-25": { CASH_SESSION: [{ start: "09:30:00", end: "16:00:00" }] },
      },
    };
    const checks = checkHolidays(altered, holidays, new Date("2026-12-20T12:00:00Z"), 6);
    expect(checks.find((c) => c.date === "2026-12-25")?.status).toBe("different");
  });

  it("uses the ET date, so a late-evening UTC time still counts as that ET day", () => {
    // 2026-12-24 03:00Z is still 23 Dec in New York: the 24 Dec early close is included.
    const checks = checkHolidays(calendar, holidays, new Date("2026-12-24T03:00:00Z"), 0);
    expect(checks.map((c) => c.date)).toEqual([]);
    const next = checkHolidays(calendar, holidays, new Date("2026-12-24T03:00:00Z"), 1);
    expect(next.map((c) => c.date)).toEqual(["2026-12-24"]);
  });
});
