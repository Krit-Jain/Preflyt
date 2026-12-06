import { describe, expect, it } from "vitest";
import { Dec } from "@preflyt/engine";
import { duration, etTime, pct, until, usd, usdShort } from "./format.js";

describe("format", () => {
  it("shortens large totals", () => {
    expect(usdShort(new Dec("7798791.47"))).toBe("$7.80M");
    expect(usdShort(new Dec("41712"))).toBe("$41.7k");
    expect(usdShort(new Dec("2.17"))).toBe("$2.17");
  });

  it("rounds only for display", () => {
    expect(usd(new Dec("130.232820512"))).toBe("$130.23");
    expect(usd(new Dec("1336.6"))).toBe("$1,336.60");
    expect(pct(new Dec("0.025640729"))).toBe("2.56%");
  });

  it("shows closure lengths in hours", () => {
    expect(duration(48 * 3_600_000)).toBe("48 h (2.0 days)");
    expect(duration(79 * 3_600_000)).toBe("79 h (3.3 days)");
  });

  it("shows session times in US Eastern time across DST", () => {
    expect(etTime(new Date("2026-12-07T01:00:00Z"))).toBe("Sun, Dec 6, 20:00 ET");
    expect(etTime(new Date("2026-07-06T00:00:00Z"))).toBe("Sun, Jul 5, 20:00 ET");
  });

  it("counts down coarsely", () => {
    const now = new Date("2026-12-05T21:00:00Z");
    expect(until(new Date("2026-12-07T01:00:00Z"), now)).toBe("in 1 day 4 h");
    expect(until(new Date("2026-12-05T21:45:00Z"), now)).toBe("in 45 min");
  });
});
