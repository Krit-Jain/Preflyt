import { describe, expect, it } from "vitest";
import { loadNvdaCalendar } from "../../../../packages/engine/src/test-support.js";
import { etMidnights, etWeekStart, sessionStrip } from "./strip.js";

describe("sessionStrip", () => {
  it("splits a week into the weekend closure and the 24/5 external period", () => {
    // Sat 5 Dec 00:00 ET to Sat 12 Dec 00:00 ET.
    const strip = sessionStrip(
      loadNvdaCalendar(),
      new Date("2026-12-05T05:00:00Z"),
      new Date("2026-12-12T05:00:00Z"),
    );
    expect(strip.map((s) => [s.regime, s.startUtc.toISOString(), s.endUtc.toISOString()])).toEqual([
      ["CLOSED", "2026-12-05T05:00:00.000Z", "2026-12-07T01:00:00.000Z"],
      ["EXTERNAL", "2026-12-07T01:00:00.000Z", "2026-12-12T01:00:00.000Z"],
      ["CLOSED", "2026-12-12T01:00:00.000Z", "2026-12-12T05:00:00.000Z"],
    ]);
  });
});

describe("US Eastern week helpers", () => {
  it("finds Sunday midnight ET, in standard and daylight time", () => {
    expect(etWeekStart(new Date("2026-12-05T21:00:00Z"))).toEqual(new Date("2026-11-29T05:00:00Z"));
    expect(etWeekStart(new Date("2026-07-08T12:00:00Z"))).toEqual(new Date("2026-07-05T04:00:00Z"));
  });

  it("lists each ET midnight, including across the November DST change", () => {
    const days = etMidnights(new Date("2026-10-31T04:00:00Z"), new Date("2026-11-03T05:00:00Z"));
    expect(days.map((d) => d.toISOString())).toEqual([
      "2026-10-31T04:00:00.000Z",
      "2026-11-01T04:00:00.000Z",
      "2026-11-02T05:00:00.000Z",
    ]);
  });
});
