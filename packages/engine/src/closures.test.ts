import { describe, expect, it } from "vitest";
import { observeClosure, type IndexPoint, type MarkBar } from "./closures.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const start = Date.parse("2026-11-28T01:00:00Z"); // Fri 20:00 EST
const reopen = Date.parse("2026-11-30T01:00:00Z"); // Sun 20:00 EST
const period = { startUtc: new Date(start), reopenUtc: new Date(reopen) };
const options = { settleMs: 5 * MIN, maxGapMs: 30 * MIN };

const point = (timeMs: number, indexUsd: string): IndexPoint => ({ timeMs, indexUsd });
const bar = (timeMs: number, markLowUsd: string, markHighUsd: string): MarkBar => ({
  timeMs,
  durationMs: HOUR,
  markLowUsd,
  markHighUsd,
});

const points = [
  point(start - 10 * MIN, "99"),
  point(start, "100"), // last external index: the reference
  point(start + 24 * HOUR, "103"),
  point(reopen - 5 * MIN, "104"), // last internal (impact-priced) index
  point(reopen, "104"),
  point(reopen + 5 * MIN, "92"), // first index after the settle window: the reopen price
  point(reopen + 10 * MIN, "93"),
];
const bars = [
  bar(start - HOUR, "90", "110"), // before the period: ignored
  bar(start, "98", "101"),
  bar(start + 24 * HOUR, "100", "104.5"),
  bar(reopen - HOUR, "97.5", "104"),
  bar(reopen, "91", "105"), // after reopen: ignored
];

describe("observeClosure", () => {
  it("measures drift, snap and gap from the index, and the in-closure mark range", () => {
    const o = observeClosure(period, points, bars, options);
    expect(o).not.toBeNull();
    expect(o?.referenceUsd.toString()).toBe("100");
    expect(o?.lastInternalUsd.toString()).toBe("104");
    expect(o?.reopenUsd.toString()).toBe("92");
    expect(o?.markHighUsd.toString()).toBe("104.5");
    expect(o?.markLowUsd.toString()).toBe("97.5");
    expect(o?.driftFraction.toString()).toBe("0.04"); // 104 / 100 - 1
    expect(o?.snapFraction.toFixed(6)).toBe("-0.115385"); // 92 / 104 - 1
    expect(o?.gapFraction.toString()).toBe("-0.08"); // 92 / 100 - 1
    expect(o?.maxUpFraction.toString()).toBe("0.045"); // 104.5 / 100 - 1
    expect(o?.maxDownFraction.toString()).toBe("0.025"); // 1 - 97.5 / 100
  });

  it("returns null when no index point is close enough before the period starts", () => {
    const late = points.filter((p) => p.timeMs >= start + HOUR);
    expect(observeClosure(period, late, bars, options)).toBeNull();
  });

  it("returns null when no index point follows the reopen within the allowed gap", () => {
    const early = points.filter((p) => p.timeMs < reopen + 5 * MIN);
    expect(observeClosure(period, early, bars, options)).toBeNull();
  });

  it("returns null when no mark bar lies inside the period", () => {
    expect(observeClosure(period, points, [bars[0] as MarkBar], options)).toBeNull();
  });

  it("does not depend on input order", () => {
    const shuffled = [...points].reverse();
    expect(
      observeClosure(period, shuffled, [...bars].reverse(), options)?.gapFraction.toString(),
    ).toBe("-0.08");
  });
});
