import { describe, expect, it } from "vitest";
import { toSessionCalendar } from "@preflyt/adapters";
import { Dec } from "@preflyt/engine";
import { calendarIdOf, loadRecordedSnapshot } from "../data/source.js";
import {
  DEFAULT_ORDER,
  isLadder,
  ladderFor,
  partialFills,
  positionDraftFor,
  tickUsdOf,
  twapWindow,
  type Ladder,
} from "./order.js";

const snapshot = await loadRecordedSnapshot("2026-12-06");
const nvda = snapshot.markets.find((m) => m.symbol === "NVDA");
if (!nvda) throw new Error("the recording has NVDA");
const rawCalendar = snapshot.calendars.get(calendarIdOf(nvda));
if (!rawCalendar) throw new Error("the recording has NVDA's calendar");
const calendar = toSessionCalendar(rawCalendar);

const scale = {
  ...DEFAULT_ORDER,
  kind: "scale" as const,
  lowerUsd: "100",
  upperUsd: "110",
  sizeBase: "1",
};
function ladder(order = scale): Ladder {
  const l = ladderFor(order, nvda as NonNullable<typeof nvda>);
  if (!isLadder(l)) throw new Error(JSON.stringify(l));
  return l;
}

describe("ladderFor", () => {
  it("reads NVDA's tick from Phoenix's data: 10 quote lots × 10³ / 10⁶ = $0.01", () => {
    expect(tickUsdOf(nvda)?.toString()).toBe("0.01");
  });

  it("builds Phoenix's ladder and its average price", () => {
    const l = ladder();
    expect(l.levels.map((x) => [x.priceUsd.toFixed(2), x.sizeBase.toString()])).toEqual([
      ["100.00", "0.2"],
      ["102.50", "0.2"],
      ["105.00", "0.2"],
      ["107.50", "0.2"],
      ["110.00", "0.2"],
    ]);
    expect([l.totalBase.toString(), l.averageUsd.toString()]).toEqual(["1", "105"]);
  });

  it("names the fields to fix", () => {
    const errors = ladderFor({ ...scale, upperUsd: "90", count: "1", sizeBase: "" }, nvda);
    expect(Object.keys(errors).sort()).toEqual(["count", "sizeBase", "upperUsd"]);
  });

  it("turns the filled ladder into the position the check reads", () => {
    const draft = { side: "long" as const, entryPriceUsd: "", positionUsd: "", leverage: "10" };
    expect(positionDraftFor(draft, ladder())).toEqual({
      ...draft,
      entryPriceUsd: "105",
      positionUsd: "105",
    });
  });
});

describe("partialFills", () => {
  const rows = partialFills(ladder(), "long", new Dec(10), nvda) ?? [];

  it("fills a long's bids from the highest down", () => {
    expect(rows.map((r) => [r.filled, r.sizeBase.toString(), r.averageUsd.toFixed(2)])).toEqual([
      [1, "0.2", "110.00"],
      [2, "0.4", "108.75"],
      [3, "0.6", "107.50"],
      [4, "0.8", "106.25"],
      [5, "1", "105.00"],
    ]);
  });

  it("matches the single-position formula once every order has filled", () => {
    // Collateral 105 / 10 = 10.5; 10.5 + (P − 105) < 0.5 × P / 20, so P < 94.5 / 0.975 = 96.9231.
    expect(rows.at(-1)?.liquidationUsd?.toFixed(4)).toBe("96.9231");
  });

  it("counts the resting bids as Phoenix does after the first fill", () => {
    // 0.2 filled at 110, bids 0.8 resting (highest 107.5). Below 107.5:
    // IM = 1.0P / 20 + 0.8(107.5 − P) = 86 − 0.75P, maintenance 43 − 0.375P;
    // equity 10.5 + 0.2(P − 110) = 0.2P − 11.5. Liquidatable when P < 54.5 / 0.575 = 94.7826.
    expect(rows[0]?.liquidationUsd?.toFixed(4)).toBe("94.7826");
  });
});

describe("twapWindow", () => {
  it("counts the part of the run after Friday's close", () => {
    // NVDA closes at 20:00 New York on Fri 4 Dec 2026 (01:00 UTC). From 19:45, 30 minutes: 15 closed.
    const w = twapWindow(calendar, new Date("2026-12-05T00:45:00Z"), "30");
    expect([w?.closedMinutes, w?.totalMinutes, w?.endsAt.toISOString()]).toEqual([
      15,
      30,
      "2026-12-05T01:15:00.000Z",
    ]);
  });

  it("counts a run that starts while closed in full", () => {
    expect(twapWindow(calendar, new Date("2026-12-05T12:00:00Z"), "60")?.closedMinutes).toBe(60);
  });

  it("finds no closed time in a run during the trading week", () => {
    expect(twapWindow(calendar, new Date("2026-12-02T15:00:00Z"), "120")?.closedMinutes).toBe(0);
    expect(twapWindow(calendar, new Date("2026-12-02T15:00:00Z"), "0")).toBeNull();
  });
});
