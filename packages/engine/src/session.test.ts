import { describe, expect, it } from "vitest";
import {
  closedPeriodFor,
  closedPeriodsBetween,
  regimeAt,
  type SessionCalendar,
} from "./session.js";
import { loadNvdaCalendar } from "./test-support.js";

const calendar = loadNvdaCalendar();
const utc = (iso: string) => new Date(iso);
const iso = (d: Date) => d.toISOString();
const hours = (ms: number) => ms / 3_600_000;

describe("regimeAt", () => {
  it("is CLOSED on a Saturday, from Friday 20:00 EST to Sunday 20:00 EST", () => {
    const r = regimeAt(calendar, utc("2026-12-05T14:00:00Z"));
    expect(r.regime).toBe("CLOSED");
    expect(r.session).toBe("INTERNAL");
    expect(iso(r.sinceUtc)).toBe("2026-12-05T01:00:00.000Z");
    // Matches Phoenix's own nextMarketTransitionUtc for this weekend.
    expect(iso(r.untilUtc)).toBe("2026-12-07T01:00:00.000Z");
  });

  it("treats the reopen instant as EXTERNAL and one second before as CLOSED", () => {
    expect(regimeAt(calendar, utc("2026-12-07T01:00:00Z")).regime).toBe("EXTERNAL");
    expect(regimeAt(calendar, utc("2026-12-07T01:00:00Z")).session).toBe("OVERNIGHT");
    expect(regimeAt(calendar, utc("2026-12-07T00:59:59Z")).regime).toBe("CLOSED");
  });

  it("reports the named external session", () => {
    expect(regimeAt(calendar, utc("2026-12-02T15:00:00Z")).session).toBe("CASH_SESSION");
    expect(regimeAt(calendar, utc("2026-12-02T10:00:00Z")).session).toBe("PRE_MARKET");
    expect(regimeAt(calendar, utc("2026-12-02T22:00:00Z")).session).toBe("POST_MARKET");
    expect(regimeAt(calendar, utc("2026-12-08T06:00:00Z")).session).toBe("OVERNIGHT");
  });

  it("merges consecutive external sessions into one external period", () => {
    const r = regimeAt(calendar, utc("2026-12-02T15:00:00Z"));
    expect(iso(r.sinceUtc)).toBe("2026-11-30T01:00:00.000Z");
    expect(iso(r.untilUtc)).toBe("2026-12-05T01:00:00.000Z");
  });

  it("reports UNSCHEDULED for a time the calendar does not cover", () => {
    const sparse: SessionCalendar = {
      ...calendar,
      dateOverrides: { ...calendar.dateOverrides, "2026-12-09": {} },
    };
    expect(regimeAt(sparse, utc("2026-12-09T15:00:00Z")).regime).toBe("UNSCHEDULED");
  });
});

describe("closedPeriodFor", () => {
  it("returns the next weekend when called mid-week", () => {
    const p = closedPeriodFor(calendar, utc("2026-12-02T15:00:00Z"));
    expect(p.isCurrent).toBe(false);
    expect(iso(p.startUtc)).toBe("2026-12-05T01:00:00.000Z");
    expect(iso(p.reopenUtc)).toBe("2026-12-07T01:00:00.000Z");
    expect(hours(p.durationMs)).toBe(48);
    expect(p.overrideDates).toEqual([]);
  });

  it("returns the current period when already closed", () => {
    const p = closedPeriodFor(calendar, utc("2026-12-05T14:00:00Z"));
    expect(p.isCurrent).toBe(true);
    expect(iso(p.reopenUtc)).toBe("2026-12-07T01:00:00.000Z");
  });

  it("is 47 hours over the March DST change (EST close, EDT reopen)", () => {
    const p = closedPeriodFor(calendar, utc("2026-03-07T12:00:00Z"));
    expect(iso(p.startUtc)).toBe("2026-03-07T01:00:00.000Z");
    expect(iso(p.reopenUtc)).toBe("2026-03-09T00:00:00.000Z");
    expect(hours(p.durationMs)).toBe(47);
  });

  it("is 49 hours over the November DST change (EDT close, EST reopen)", () => {
    const p = closedPeriodFor(calendar, utc("2026-10-31T12:00:00Z"));
    expect(iso(p.startUtc)).toBe("2026-10-31T00:00:00.000Z");
    expect(iso(p.reopenUtc)).toBe("2026-11-02T01:00:00.000Z");
    expect(hours(p.durationMs)).toBe(49);
  });

  it("closes for Thanksgiving from Wednesday 20:00 to Thursday 20:00 EST", () => {
    const p = closedPeriodFor(calendar, utc("2026-11-26T15:00:00Z"));
    expect(iso(p.startUtc)).toBe("2026-11-26T01:00:00.000Z");
    expect(iso(p.reopenUtc)).toBe("2026-11-27T01:00:00.000Z");
    expect(p.overrideDates).toEqual(["2026-11-25", "2026-11-26"]);
  });

  it("closes at 13:00 EST after the Black Friday early close, until Sunday 20:00", () => {
    const p = closedPeriodFor(calendar, utc("2026-11-27T19:00:00Z"));
    expect(iso(p.startUtc)).toBe("2026-11-27T18:00:00.000Z");
    expect(iso(p.reopenUtc)).toBe("2026-11-30T01:00:00.000Z");
    expect(hours(p.durationMs)).toBe(55);
  });

  it("spans 79 hours over Christmas: Thursday 13:00 EST to Sunday 20:00 EST", () => {
    const p = closedPeriodFor(calendar, utc("2026-12-24T17:00:00Z"));
    expect(p.isCurrent).toBe(false);
    expect(iso(p.startUtc)).toBe("2026-12-24T18:00:00.000Z");
    expect(iso(p.reopenUtc)).toBe("2026-12-28T01:00:00.000Z");
    expect(hours(p.durationMs)).toBe(79);
    expect(p.overrideDates).toEqual(["2026-12-24", "2026-12-25"]);
  });

  it("spans 72 hours over Juneteenth: Thursday 20:00 EDT to Sunday 20:00 EDT", () => {
    const p = closedPeriodFor(calendar, utc("2026-06-19T12:00:00Z"));
    expect(iso(p.startUtc)).toBe("2026-06-19T00:00:00.000Z");
    expect(iso(p.reopenUtc)).toBe("2026-06-22T00:00:00.000Z");
    expect(hours(p.durationMs)).toBe(72);
  });
});

describe("closedPeriodsBetween", () => {
  it("lists every closed period starting in November 2026, holidays included", () => {
    const periods = closedPeriodsBetween(
      calendar,
      utc("2026-11-01T00:00:00Z"),
      utc("2026-12-01T00:00:00Z"),
    );
    expect(periods.map((p) => [iso(p.startUtc), iso(p.reopenUtc)])).toEqual([
      ["2026-11-07T01:00:00.000Z", "2026-11-09T01:00:00.000Z"],
      ["2026-11-14T01:00:00.000Z", "2026-11-16T01:00:00.000Z"],
      ["2026-11-21T01:00:00.000Z", "2026-11-23T01:00:00.000Z"],
      ["2026-11-26T01:00:00.000Z", "2026-11-27T01:00:00.000Z"],
      ["2026-11-27T18:00:00.000Z", "2026-11-30T01:00:00.000Z"],
    ]);
  });

  it("excludes a period that has not reopened by the end of the range", () => {
    const periods = closedPeriodsBetween(
      calendar,
      utc("2026-12-01T00:00:00Z"),
      utc("2026-12-06T00:00:00Z"),
    );
    expect(periods).toEqual([]);
  });
});
