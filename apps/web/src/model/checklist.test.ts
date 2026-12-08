import { describe, expect, it } from "vitest";
import { loadRecordedSnapshot } from "../data/source.js";
import { buildCheck } from "./check.js";
import { Dec } from "@preflyt/engine";
import { buildChecklist } from "./checklist.js";
import { upcomingClosures } from "./timeline.js";
import { loadNvdaCalendar } from "../../../../packages/engine/src/test-support.js";

const snapshot = await loadRecordedSnapshot("2026-12-05");
const at = new Date("2026-12-05T21:00:00Z");
const first = upcomingClosures(loadNvdaCalendar(), at, 7)[0];
if (!first) throw new Error("no closure in the test calendar");
const closure = first;

function check(leverage: string) {
  const draft = { side: "long" as const, entryPriceUsd: "133.66", positionUsd: "1000", leverage };
  const o = buildCheck(snapshot, "NVDA", { kind: "manual", draft }, at);
  if (!o.ok) throw new Error("setup failed");
  return o.result;
}

describe("buildChecklist", () => {
  it("fails the bounds item for a 20x long and reports past crossings as caution", () => {
    const items = buildChecklist({
      result: check("20"),
      history: {
        sampleSize: 26,
        duringClosure: 1,
        atReopenOnly: 0,
        total: 1,
        fromUtc: null,
        toUtc: null,
        isSufficient: true,
      },
      closure: closure,
      at,
    });
    expect(items.map((i) => [i.id, i.status])).toEqual([
      ["session", "info"],
      ["bounds", "fail"],
      ["history", "caution"],
      ["length", "info"],
      ["earnings", "pass"],
    ]);
    expect(items[0]?.summary).toBe("Closed now. Reopens Sun, Dec 6, 20:00 ET, in 1 day 4 h.");
    expect(items[2]?.summary).toBe(
      "1 of the past 26 would have crossed (1 while closed, 0 at reopen).",
    );
  });

  it("marks a 10x long as reopen-only, and thin history as such", () => {
    const items = buildChecklist({
      result: check("10"),
      history: {
        sampleSize: 8,
        duringClosure: 0,
        atReopenOnly: 0,
        total: 0,
        fromUtc: null,
        toUtc: null,
        isSufficient: false,
      },
      closure: closure,
      at,
    });
    expect(items[1]?.status).toBe("caution");
    expect(items[2]).toMatchObject({
      status: "pass",
      summary:
        "0 of the past 8 would have crossed (0 while closed, 0 at reopen). Fewer than 20 closures.",
    });
  });

  it("says when no history exists", () => {
    const items = buildChecklist({ result: check("5"), history: null, closure: closure, at });
    expect(items[2]).toMatchObject({
      status: "info",
      summary: "No measured closures for this market yet.",
    });
  });

  it("adds a stop-loss line only when a stop is set, by whether the mark can reach it", () => {
    const base = { result: check("10"), history: null, closure, at };
    expect(buildChecklist(base).some((i) => i.id === "stop")).toBe(false);

    const beyond = buildChecklist({
      ...base,
      stop: { priceUsd: new Dec("125.5"), reach: "beyond" },
    });
    expect(beyond.find((i) => i.id === "stop")).toMatchObject({
      status: "caution",
      summary:
        "$125.50 is beyond the bounds: the closed-market mark cannot reach it, so the first time it can trigger is the reopen, when the price may already be past it.",
    });
    const inside = buildChecklist({ ...base, stop: { priceUsd: new Dec("130"), reach: "inside" } });
    expect(inside.find((i) => i.id === "stop")).toMatchObject({
      status: "info",
      summary:
        "$130.00 is inside the bounds: the closed-market mark can reach it, and Phoenix limits its fill to the bounds.",
    });
  });
});
