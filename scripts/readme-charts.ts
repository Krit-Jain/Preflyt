/**
 * Draws the README's charts from the committed study outputs, so every bar and
 * point is a number from fixtures/research or fixtures/history.
 *
 *   pnpm readme:charts      # writes docs/assets/*.svg
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { observationFromRecord, type ClosureRecord } from "@preflyt/engine";
import { INK, bar, card, line, pctLabel, text } from "./lib/svg-chart.js";

const OUT = join("docs", "assets");
const json = async <T>(path: string) => JSON.parse(await readFile(path, "utf8")) as T;

interface Reopen {
  recording: { firstUtc: string };
  markets: {
    symbol: string;
    weekendMoveFraction: number;
    reopenFromFridayFraction: number | null;
    index: { snapFraction: number } | null;
  }[];
}
interface Scan {
  scannedAt: string;
  agreement: Record<
    "liquidation" | "liquidationWithOrders" | "maintenance" | "backstop",
    { compared: number; withinTenthPct: number }
  > & {
    /** Only in scans run after the order-aware model was added. */
    liquidationWithOrdersAggregate?: { compared: number; withinTenthPct: number };
  };
}
interface Impact {
  horizons: { horizonMs: number; n: number; modelMaeFraction: number; holdMaeFraction: number }[];
}

const reopen = await json<Reopen>(join("fixtures", "research", "reopen-study.json"));
const impact = await json<Impact>(join("fixtures", "research", "impact-pricing-study.json"));
const scans: { label: string; scan: Scan }[] = [
  { label: "Weekend", scan: await json<Scan>(join("fixtures", "research", "exchange-scan.json")) },
];
const tradingDay = join("fixtures", "research", "exchange-scan-trading-day.json");
try {
  scans.push({ label: "Trading day", scan: await json<Scan>(tradingDay) });
} catch {
  // The trading-day scan is optional; the chart shows the scans that exist.
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

/** 1. Where each market reopened, against where its weekend price had gone. */
function overshoot(): string {
  const pts = reopen.markets.filter((m) => m.reopenFromFridayFraction !== null);
  const W = 760,
    H = 500,
    L = 72,
    R = 32,
    T = 84,
    B = 90;
  const xs = pts.map((p) => p.weekendMoveFraction);
  const ys = pts.map((p) => p.reopenFromFridayFraction as number);
  const lo = Math.floor(Math.min(...xs, ...ys, 0) * 100) / 100 - 0.01;
  const hi = Math.ceil(Math.max(...xs, ...ys) * 100) / 100 + 0.005;
  const sx = (v: number) => L + ((v - lo) / (hi - lo)) * (W - L - R);
  const sy = (v: number) => H - B - ((v - lo) / (hi - lo)) * (H - T - B);
  let g = "";
  for (let v = Math.ceil(lo * 100) / 100; v <= hi + 1e-9; v += 0.02) {
    g += line(sx(v), T, sx(v), H - B, INK.grid) + line(L, sy(v), W - R, sy(v), INK.grid);
    g += text(sx(v), H - B + 18, pctLabel(v, 0, true), { anchor: "middle", size: 11 });
    g += text(L - 8, sy(v) + 4, pctLabel(v, 0, true), { anchor: "end", size: 11 });
  }
  g += line(L, sy(0), W - R, sy(0), INK.axis, 1.5, "5 4");
  g += text(W - R - 4, sy(0) - 6, "reopened at Friday's price", { anchor: "end", size: 11 });
  g += line(sx(lo), sy(lo), sx(hi), sy(hi), INK.axis, 1.5, "5 4");
  g += text(sx(hi) - 4, sy(hi) + 16, "reopened at the weekend price", { anchor: "end", size: 11 });
  const labelled = [...pts]
    .sort((a, b) => b.weekendMoveFraction - a.weekendMoveFraction)
    .slice(0, 3);
  for (const p of pts) {
    const cx = sx(p.weekendMoveFraction),
      cy = sy(p.reopenFromFridayFraction as number);
    g += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5" fill="${INK.blue}" stroke="${INK.surface}" stroke-width="1.5"/>`;
    if (labelled.includes(p)) g += text(cx + 8, cy + 4, p.symbol, { fill: INK.text, size: 11 });
  }
  g += text(
    (L + W - R) / 2,
    H - B + 40,
    "Phoenix's price at the end of the closure, against Friday",
    { anchor: "middle", size: 12 },
  );
  g += `<text transform="translate(18 ${(T + H - B) / 2}) rotate(-90)" font-size="12" fill="${INK.muted}" text-anchor="middle" font-family="-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">First price after the reopen, against Friday</text>`;
  const above = xs.filter((x) => x > 0).length;
  return card(
    W,
    H,
    "The weekend price ran ahead; the reopen came back",
    `${pts.length} Phoenix stock perps, weekend of 5–7 Dec 2026. ${above} ended the closure above Friday; most reopened near Friday's price.`,
    "Source: pnpm study:reopen (fixtures/research/reopen-study.json). Mark prices, RECORDED.",
    g,
  );
}

/** 2. The jump at the reopen: this weekend against every past closure, as shares of each group. */
async function jumps(): Promise<string> {
  const dir = join("fixtures", "history", "phoenix-closures");
  const start = Date.parse(reopen.recording.firstUtc);
  const past: number[] = [];
  for (const f of (await readdir(dir)).filter((f) => f.endsWith(".json"))) {
    const d = await json<{ closures: ClosureRecord[] }>(join(dir, f));
    for (const o of d.closures.map(observationFromRecord))
      if (o.reopenUtc.getTime() < start) past.push(Number(o.snapFraction.abs()));
  }
  const now = reopen.markets.flatMap((m) => (m.index ? [Math.abs(m.index.snapFraction)] : []));
  const STEP = 0.0025;
  const top = Math.ceil(Math.max(...past, ...now) / STEP) * STEP;
  const bins = Math.round(top / STEP);
  const hist = (xs: number[]) => {
    const h = Array<number>(bins).fill(0);
    for (const x of xs) {
      const i = Math.min(bins - 1, Math.floor(x / STEP));
      h[i] = (h[i] ?? 0) + 1;
    }
    return h.map((c) => c / xs.length);
  };
  const W = 760,
    H = 470,
    L = 72,
    R = 32,
    T = 96,
    rowH = 120,
    gap = 46;
  const sx = (v: number) => L + (v / top) * (W - L - R);
  const bw = (W - L - R) / bins;
  const rows = [
    { name: `${past.length} past closures, Jun–Nov 2026`, data: past, fill: INK.neutral },
    { name: `${now.length} markets, reopen of 7 Dec 2026`, data: now, fill: INK.orange },
  ];
  const maxShare = Math.max(...rows.flatMap((r) => hist(r.data)));
  let g = "";
  rows.forEach((r, i) => {
    const y0 = T + i * (rowH + gap);
    const base = y0 + rowH;
    g += text(L, y0 - 8, r.name, { fill: INK.text, size: 12, weight: 600 });
    g += line(L, base, W - R, base, INK.axis);
    hist(r.data).forEach((s, b) => {
      const h = (s / maxShare) * (rowH - 10);
      g += bar(L + b * bw + 1, base - h, bw - 2, h, r.fill);
    });
    const m = median(r.data);
    g += line(sx(m), y0 + 4, sx(m), base, INK.text, 1.5, "3 3");
    g += text(sx(m) + 6, y0 + 16, `median ${pctLabel(m, 2)}`, { fill: INK.text, size: 11 });
  });
  const axisY = T + 2 * rowH + gap + 18;
  for (let v = 0; v <= top + 1e-9; v += 0.005)
    g += text(sx(v), axisY, pctLabel(v, 1), { anchor: "middle", size: 11 });
  g += text(
    (L + W - R) / 2,
    axisY + 22,
    "Size of the jump when the market reopened (Phoenix index, 5 min after)",
    { anchor: "middle", size: 12 },
  );
  return card(
    W,
    H,
    "This weekend's reopen jump was unusually large",
    "Each row is a share of its own group, so the two are comparable. Bars use 0.25% bins.",
    "Sources: pnpm study:closures (HISTORICAL) and pnpm study:reopen (RECORDED).",
    g,
  );
}

/** 3. The fixed-book scenario's error against assuming no change, out of sample. */
function scenario(): string {
  const hs = impact.horizons.filter((h) => h.n > 0);
  const W = 760,
    L = 150,
    R = 190,
    T = 96,
    rowH = 64;
  const H = T + hs.length * rowH + 64;
  const max = Math.max(...hs.flatMap((h) => [h.modelMaeFraction, h.holdMaeFraction]));
  const sx = (v: number) => (v / max) * (W - L - R);
  let g = `<rect x="${L}" y="70" width="12" height="12" rx="3" fill="${INK.blue}"/>${text(L + 18, 80, "Preflyt's scenario (book held fixed)", { size: 12 })}`;
  g += `<rect x="${L + 250}" y="70" width="12" height="12" rx="3" fill="${INK.neutral}"/>${text(L + 268, 80, "Assume the price does not move", { size: 12 })}`;
  hs.forEach((h, i) => {
    const y = T + i * rowH;
    g += text(L - 12, y + 24, `${Math.round(h.horizonMs / 60_000)} min ahead`, {
      anchor: "end",
      fill: INK.text,
      size: 13,
    });
    g += text(L - 12, y + 40, `${h.n.toLocaleString("en-US")} tests`, { anchor: "end", size: 11 });
    [
      [h.modelMaeFraction, INK.blue],
      [h.holdMaeFraction, INK.neutral],
    ].forEach(([v, fill], j) => {
      const yy = y + 8 + j * 22;
      g += bar(L, yy, sx(v as number), 18, fill as string, true);
      g += text(L + sx(v as number) + 8, yy + 13, `${((v as number) * 10_000).toFixed(1)} bp`, {
        fill: INK.text,
        size: 12,
      });
    });
    g += text(
      W - 24,
      y + 30,
      `${Math.round((1 - h.modelMaeFraction / h.holdMaeFraction) * 100)}% smaller`,
      { anchor: "end", fill: INK.text, size: 12, weight: 600 },
    );
  });
  return card(
    W,
    H,
    "Where the weekend price heads: tested on data the fit never saw",
    "Mean error against the price Phoenix actually recorded later (lower is better).",
    "Source: pnpm study:impact (fixtures/research/impact-pricing-study.json), second half of a 12-hour recording. MODELLED.",
    g,
  );
}

/** 4. Preflyt's margin model against Phoenix's own figures on every active account. */
function agreement(): string {
  const rowsDef = [
    ["liquidation", "Liquidation price, accounts without resting orders"],
    ["liquidationWithOrders", "With resting orders: margin scaled with price"],
    ["liquidationWithOrdersAggregate", "With resting orders: Phoenix's order-aware rule"],
    ["maintenance", "Maintenance margin = 50% of initial (orders included)"],
    ["backstop", "Backstop margin = 20% of initial (orders included)"],
  ] as const;
  const W = 760,
    L = 24,
    T = 100,
    rowH = 50 + (scans.length - 1) * 22;
  const H = T + rowsDef.length * rowH + 40;
  const barX = 380,
    barW = 200;
  let g = text(barX, 84, "Share within 0.1% of Phoenix's figure", { size: 12 });
  rowsDef.forEach(([key, name], i) => {
    const y = T + i * rowH;
    g += text(L, y + 16, name, { fill: INK.text, size: 13 });
    scans.forEach((s, j) => {
      const a = s.scan.agreement[key];
      const yy = y + 4 + j * 22;
      if (!a) {
        g += text(
          barX,
          yy + 13,
          `not measured${scans.length > 1 ? ` · ${s.label.toLowerCase()}` : ""}`,
          {
            size: 12,
          },
        );
        return;
      }
      const share = a.compared === 0 ? 0 : a.withinTenthPct / a.compared;
      g +=
        bar(barX, yy, barW, 16, INK.grid, true) +
        bar(barX, yy, barW * share, 16, j === 0 ? INK.blue : INK.orange, true);
      g += text(
        barX + barW + 10,
        yy + 13,
        `${a.withinTenthPct} of ${a.compared}${scans.length > 1 ? ` · ${s.label.toLowerCase()}` : ""}`,
        { fill: INK.text, size: 12 },
      );
    });
  });
  const when = scans
    .map(
      (s) => `${s.label.toLowerCase()} scan ${s.scan.scannedAt.slice(0, 16).replace("T", " ")} UTC`,
    )
    .join("; ");
  return card(
    W,
    H,
    "Checked against Phoenix on every active trader's account",
    "Preflyt's maths, run on real positions, compared with the figures Phoenix itself reports.",
    `Source: pnpm scan:exchange (${when}). Totals only; no addresses kept.`,
    g,
  );
}

await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, "weekend-overshoot.svg"), overshoot());
await writeFile(join(OUT, "reopen-jumps.svg"), await jumps());
await writeFile(join(OUT, "scenario-test.svg"), scenario());
await writeFile(join(OUT, "margin-check.svg"), agreement());
console.log(`wrote 4 charts to ${OUT}`);
