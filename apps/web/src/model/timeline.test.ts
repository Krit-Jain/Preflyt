import { describe, expect, it } from "vitest";
import { loadNvdaCalendar } from "../../../../packages/engine/src/test-support.js";
import { lastListedOverride, upcomingClosures } from "./timeline.js";

const HOUR = 3_600_000;

describe("upcomingClosures", () => {
  it("starts with the current weekend and includes the 79-hour Christmas closure", () => {
    const entries = upcomingClosures(loadNvdaCalendar(), new Date("2026-12-05T21:00:00Z"), 30);
    expect(entries[0]).toMatchObject({
      isCurrent: true,
      startUtc: new Date("2026-12-05T01:00:00Z"),
      reopenUtc: new Date("2026-12-07T01:00:00Z"),
      durationMs: 48 * HOUR,
    });
    const christmas = entries.find((e) => e.overrideDates.includes("2026-12-25"));
    expect(christmas?.durationMs).toBe(79 * HOUR);
    expect(entries.slice(1).every((e) => !e.isCurrent)).toBe(true);
  });

  it("has no current entry while external prices are live", () => {
    // Tuesday 8 Dec 2026, 15:00 ET.
    const entries = upcomingClosures(loadNvdaCalendar(), new Date("2026-12-08T20:00:00Z"), 7);
    expect(entries.map((e) => e.isCurrent)).toEqual([false]);
    expect(entries[0]?.startUtc).toEqual(new Date("2026-12-12T01:00:00Z"));
  });
});

describe("holiday coverage", () => {
  it("flags closures after the last holiday Phoenix's calendar lists", () => {
    const calendar = loadNvdaCalendar();
    // The recorded calendar lists overrides up to Christmas 2026 and none for 2027.
    expect(lastListedOverride(calendar)).toBe("2026-12-25");
    const entries = upcomingClosures(calendar, new Date("2026-12-05T21:00:00Z"), 30);
    const flags = entries.map((e) => [
      e.startUtc.toISOString().slice(0, 10),
      e.beyondListedHolidays,
    ]);
    // Christmas starts 24 Dec (listed); the New Year weekend starts 1 Jan 2027 (local), beyond it.
    expect(flags).toContainEqual(["2026-12-24", false]);
    expect(flags.at(-1)).toEqual(["2027-01-02", true]);
  });
});
