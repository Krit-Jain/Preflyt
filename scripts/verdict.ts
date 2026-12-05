/**
 * Prints Preflyt verdicts for the synthetic positions in fixtures/positions,
 * against the NVDA market recorded on 5 Dec 2026. Runs offline.
 *
 *   pnpm verdict
 */
import { Dec, type Dec as DecValue } from "@preflyt/engine";
import { evaluateSyntheticPositions } from "./lib/synthetic-verdicts.js";

const pct = (fraction: DecValue | null) =>
  fraction === null ? "n/a" : `${fraction.times(100).toFixed(2)}%`;

const etFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const et = (date: Date) => `${etFormat.format(date)} ET`;

const results = await evaluateSyntheticPositions();
const first = results[0];
if (first) {
  const { context, boundSource } = first.market;
  const bandPct = new Dec(context.boundFraction).times(100).toFixed(3);
  console.log(
    `Market ${context.symbol} [RECORDED 2026-12-05]: reference ${String(context.referencePriceUsd)} USD, ` +
      `band ±${bandPct}% (${boundSource})`,
  );
  console.log("Positions [SYNTHETIC] · liquidation prices [MODELLED]\n");
}

for (const { position, verdict } of results) {
  const leverage = verdict.effectiveLeverage?.toFixed(1) ?? "n/a";
  console.log(`${position.id}  (${position.side} ${leverage}x, at ${et(verdict.evaluatedAt)})`);
  console.log(`  regime          ${verdict.regime.regime} (${verdict.regime.session ?? "none"})`);
  console.log(`  verdict         ${verdict.headline}`);
  console.log(`  at closure      ${verdict.closure.exposure}`);
  console.log(
    `  liquidation     ${verdict.liquidationPriceUsd?.toFixed(2) ?? "none"} USD, ` +
      `${pct(verdict.closure.adverseDistanceFraction)} adverse move`,
  );
  console.log(`  band edge       ${verdict.closure.adverseBandEdgeUsd.toFixed(2)} USD`);
  console.log(
    `  closed period   ${et(verdict.closedPeriod.startUtc)} → reopen ${et(verdict.closedPeriod.reopenUtc)}`,
  );
  console.log(
    `  crossover       ${position.side}s above ${verdict.crossoverLeverage.toFixed(2)}x can be liquidated while closed\n`,
  );
}
