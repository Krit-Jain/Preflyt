import { describe, expect, it } from "vitest";
import { Dec } from "./decimal.js";
import { averageFill, emaToward, impactTarget, timeToReach } from "./impact.js";

const HOUR_MS = 3_600_000;

describe("averageFill", () => {
  it("walks the levels until the notional is filled", () => {
    // $400 at 100 (4 shares), then $600 at 90 (6.666… shares): $1 000 / 10.666… = 93.75.
    expect(
      averageFill(
        [
          ["100", "4"],
          ["90", "10"],
        ],
        new Dec(1000),
      )?.toFixed(10),
    ).toBe("93.7500000000");
  });

  it("returns null when the side is too thin", () => {
    expect(averageFill([["100", "1"]], new Dec(1000))).toBeNull();
    expect(averageFill([], new Dec(1000))).toBeNull();
  });
});

describe("impactTarget", () => {
  const book = {
    bids: [
      ["100", "4"],
      ["90", "10"],
    ] as const,
    asks: [
      ["96", "5"],
      ["100", "10"],
    ] as const,
  };

  it("pulls up when selling the notional would fetch more than the previous price", () => {
    // Bid fill 93.75 is above 90; ask fill 98.04 is not below it.
    const t = impactTarget(book, "90", "1000");
    expect(t.impactUsd.toFixed(10)).toBe("3.7500000000");
    expect(t.targetUsd.toFixed(10)).toBe("93.7500000000");
  });

  it("pulls down to the ask fill when buying is cheaper than the previous price", () => {
    // Ask fill: $480 at 96 (5 shares) + $520 at 100 (5.2 shares) = 1 000 / 10.2.
    const t = impactTarget(book, "100", "1000");
    expect(t.targetUsd.toFixed(10)).toBe(new Dec(1000).div("10.2").toFixed(10));
  });

  it("does not move when the previous price sits between both fills", () => {
    expect(impactTarget(book, "95", "1000").impactUsd.toString()).toBe("0");
  });

  it("lets a side too thin for the notional contribute nothing", () => {
    const t = impactTarget({ bids: [["120", "1"]], asks: [] }, "100", "1000");
    expect(t.bidFillUsd).toBeNull();
    expect(t.askFillUsd).toBeNull();
    expect(t.targetUsd.toString()).toBe("100");
  });

  it("rejects a non-positive notional", () => {
    expect(() => impactTarget(book, "100", "0")).toThrow(RangeError);
  });
});

describe("emaToward", () => {
  it("covers 1 − 1/e of the way in one time constant", () => {
    // 100 + 10 × (1 − e^−1) = 106.3212055882…
    expect(emaToward("100", "110", HOUR_MS, HOUR_MS).toFixed(6)).toBe("106.321206");
  });

  it("stays put with no time elapsed and moves down as well as up", () => {
    expect(emaToward("100", "110", 0, HOUR_MS).toString()).toBe("100");
    expect(emaToward("100", "90", HOUR_MS, HOUR_MS).toFixed(6)).toBe("93.678794");
  });
});

describe("timeToReach", () => {
  it("takes τ · ln 2 to cover half the way to the target", () => {
    expect(timeToReach("100", "110", "105", HOUR_MS)?.toFixed(0)).toBe("2495330");
    expect(timeToReach("100", "90", "95", HOUR_MS)?.toFixed(0)).toBe("2495330");
  });

  it("is zero at the level and null when the target stops short or points away", () => {
    expect(timeToReach("100", "110", "100", HOUR_MS)?.toString()).toBe("0");
    expect(timeToReach("100", "104", "105", HOUR_MS)).toBeNull();
    expect(timeToReach("100", "105", "105", HOUR_MS)).toBeNull();
    expect(timeToReach("100", "90", "105", HOUR_MS)).toBeNull();
  });
});
