import { describe, expect, it } from "vitest";
import { evaluatePosition, type MarketContext } from "./verdict.js";
import { loadNvdaCalendar } from "./test-support.js";

const nvda: MarketContext = {
  symbol: "NVDA",
  calendar: loadNvdaCalendar(),
  risk: {
    baseLotsDecimals: 3,
    maintenanceFraction: "0.5",
    leverageTiers: [{ maxLeverage: 20, maxSizeBaseLots: 31_975_443 }],
  },
  boundFraction: "0.05",
  referencePriceUsd: "133.66",
  earningsDates: [{ date: "2027-02-24", time: "amc" }],
};

const saturday = new Date("2026-12-05T14:00:00Z");
const wednesday = new Date("2026-12-02T15:00:00Z");

describe("evaluatePosition", () => {
  it("a 20x long during the weekend can be liquidated on Phoenix's own book", () => {
    const v = evaluatePosition(
      { side: "long", entryPriceUsd: "133.66", sizeBase: "1", collateralUsd: "6.683" },
      nvda,
      saturday,
    );
    expect(v.regime.regime).toBe("CLOSED");
    expect(v.headline).toBe("EXPOSED_DURING_CLOSURE");
    expect(v.liquidationPriceUsd?.toFixed(6)).toBe("130.232821");
    expect(v.effectiveLeverage?.toString()).toBe("20");
    expect(v.crossoverLeverage.toFixed(2)).toBe("13.56");
    expect(v.closedPeriod.reopenUtc.toISOString()).toBe("2026-12-07T01:00:00.000Z");
    expect(v.liquidationSource).toBe("MODELLED");
  });

  it("a 10x short mid-week is exposed continuously, and only at the reopen next weekend", () => {
    // (133.66 + 13.366) / 1.025 = 143.440000; distance 7.317% > 5%.
    const v = evaluatePosition(
      { side: "short", entryPriceUsd: "133.66", sizeBase: "1", collateralUsd: "13.366" },
      nvda,
      wednesday,
    );
    expect(v.regime.regime).toBe("EXTERNAL");
    expect(v.headline).toBe("EXPOSED_CONTINUOUS");
    expect(v.closure.exposure).toBe("EXPOSED_AT_REOPEN_ONLY");
    expect(v.liquidationPriceUsd?.toFixed(6)).toBe("143.440000");
    expect(v.closedPeriod.isCurrent).toBe(false);
  });

  it("a position already past its liquidation price is flagged in any regime", () => {
    const v = evaluatePosition(
      {
        side: "long",
        entryPriceUsd: "150",
        sizeBase: "1",
        collateralUsd: "7.5",
      },
      nvda,
      wednesday,
    );
    // (150 - 7.5) / 0.975 = 146.153846, above the 133.66 reference.
    expect(v.headline).toBe("ALREADY_LIQUIDATABLE");
  });

  it("uses a supplied live liquidation price instead of the model", () => {
    const v = evaluatePosition(
      {
        side: "long",
        entryPriceUsd: "133.66",
        sizeBase: "1",
        collateralUsd: "6.683",
        liquidationPriceUsd: "120",
      },
      nvda,
      saturday,
    );
    expect(v.liquidationSource).toBe("SUPPLIED");
    expect(v.headline).toBe("EXPOSED_AT_REOPEN_ONLY");
  });

  it("flags earnings on the next ET day and reports the next date otherwise", () => {
    const soon = { ...nvda, earningsDates: [{ date: "2026-12-03", time: "amc" }] };
    const position = {
      side: "long",
      entryPriceUsd: "133.66",
      sizeBase: "1",
      collateralUsd: "13.366",
    } as const;

    expect(evaluatePosition(position, soon, wednesday).nextEarnings).toEqual({
      date: "2026-12-03",
      time: "amc",
      isWithinNextDay: true,
    });
    expect(evaluatePosition(position, nvda, saturday).nextEarnings).toEqual({
      date: "2027-02-24",
      time: "amc",
      isWithinNextDay: false,
    });
  });
});
