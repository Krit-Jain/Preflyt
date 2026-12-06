import { describe, expect, it } from "vitest";
import { Dec } from "@preflyt/engine";
import { pricePull, reachOf } from "./pull.js";

const MIN = 60_000;
const model = { notionalUsd: 1000, timeConstantMs: 30 * MIN };
const band = { minUsd: new Dec(95), maxUsd: new Dec(105) };

// Asks below the price: buying $1 000 averages 98, so the target is 98.
const falling = { bids: [[97, 20]] as const, asks: [[98, 20]] as const };
// Bids above the price: selling $1 000 averages 103.
const rising = { bids: [[103, 20]] as const, asks: [[104, 20]] as const };

describe("pricePull", () => {
  const pull = pricePull(falling, new Dec(100), band, model, [30 * MIN]);

  it("finds the documented target and the pull", () => {
    expect(pull.targetUsd.toFixed(10)).toBe("98.0000000000");
    expect(pull.pullFraction.toFixed(10)).toBe("-0.0200000000");
    expect(pull.thinSide).toBeNull();
  });

  it("projects the EMA while the book holds: 100 − 2 × (1 − e^−1) after one time constant", () => {
    expect(pull.projections[0]?.priceUsd.toFixed(4)).toBe("98.7358");
  });

  it("reports what the best levels hold", () => {
    expect(pull.bestBidUsd?.toString()).toBe("1940");
    expect(pull.bestAskUsd?.toString()).toBe("1960");
  });

  it("holds a target beyond the bounds to the bound", () => {
    const deep = pricePull({ bids: [], asks: [[90, 20]] }, new Dec(100), band, model, [
      10 * 60 * MIN,
    ]);
    expect(deep.targetUsd.toFixed(10)).toBe("90.0000000000");
    expect(deep.boundedTargetUsd.toString()).toBe("95");
    expect(deep.projections[0]?.priceUsd.toString()).toBe("95");
    expect(deep.thinSide).toBe("bids");
  });
});

describe("reachOf", () => {
  const down = pricePull(falling, new Dec(100), band, model, []);

  it("times a long's liquidation price inside the pull: τ · ln 2 to cover half of it", () => {
    const r = reachOf(down, "long", new Dec(99), band, model);
    expect(r.kind).toBe("reaches");
    expect(r.kind === "reaches" && r.afterMs.toFixed(0)).toBe("1247665");
  });

  it("says when the pull stops short, points away, or the price is outside the bounds", () => {
    expect(reachOf(down, "long", new Dec("97.5"), band, model).kind).toBe("falls-short");
    expect(reachOf(down, "short", new Dec(101), band, model).kind).toBe("pulled-away");
    expect(reachOf(down, "long", new Dec(90), band, model).kind).toBe("outside-bounds");
    const up = pricePull(rising, new Dec(100), band, model, []);
    expect(reachOf(up, "short", new Dec(102), band, model).kind).toBe("reaches");
  });

  it("uses the bounded target", () => {
    const deep = pricePull({ bids: [], asks: [[90, 20]] }, new Dec(100), band, model, []);
    // Held to 95, the pull reaches 96 but never 95 itself.
    expect(reachOf(deep, "long", new Dec(96), band, model).kind).toBe("reaches");
    expect(reachOf(deep, "long", new Dec(95), band, model).kind).toBe("falls-short");
  });
});
