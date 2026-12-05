import type { ClosureExposure } from "@preflyt/engine";
import type { CheckResult } from "../model/check.js";
import type { ChecklistItem, ItemStatus } from "../model/checklist.js";
import { etTime, leverage, pct, usd } from "../model/format.js";
import { Label } from "./Label.js";

const MARK: Record<ItemStatus, { glyph: string; word: string }> = {
  pass: { glyph: "✓", word: "Clear" },
  caution: { glyph: "!", word: "Caution" },
  fail: { glyph: "×", word: "Exposed" },
  info: { glyph: "i", word: "Note" },
};

const HEADLINE: Record<ClosureExposure, { status: ItemStatus; text: string }> = {
  EXPOSED_DURING_CLOSURE: { status: "fail", text: "Can be liquidated while the market is closed" },
  EXPOSED_AT_REOPEN_ONLY: { status: "caution", text: "Can be liquidated only at the reopen" },
  ALREADY_LIQUIDATABLE: { status: "fail", text: "Already at its liquidation price" },
  NOT_LIQUIDATABLE_BY_PRICE: { status: "pass", text: "Cannot be liquidated by price" },
};

export function StatusMark({ status }: { status: ItemStatus }) {
  return (
    <span className={`mark ${status}`} role="img" aria-label={MARK[status].word}>
      {MARK[status].glyph}
    </span>
  );
}

function explain(result: CheckResult): string {
  const { closure, liquidationPriceUsd: liq } = result.verdict;
  const bounds = `${usd(closure.bandMinUsd)}–${usd(closure.bandMaxUsd)}`;
  switch (closure.exposure) {
    case "EXPOSED_DURING_CLOSURE":
      return `Its liquidation price, ${liq ? usd(liq) : ""}, sits inside the closed-market bounds (${bounds}). Phoenix's own order book can move the mark there before the stock market reopens, while the stock itself cannot be traded to hedge.`;
    case "EXPOSED_AT_REOPEN_ONLY":
      return `Its liquidation price, ${liq ? usd(liq) : ""}, is outside the bounds (${bounds}), so the closed-market mark cannot reach it. At the reopen the price moves to the real market at once; a move of ${closure.adverseDistanceFraction ? pct(closure.adverseDistanceFraction) : "–"} or more against it would liquidate it.`;
    case "ALREADY_LIQUIDATABLE":
      return "At the last real-market price the position has no margin left above Phoenix's maintenance requirement.";
    case "NOT_LIQUIDATABLE_BY_PRICE":
      return "A long backed by its full value has no liquidation price.";
  }
}

export function Verdict({
  result,
  items,
}: {
  result: CheckResult;
  items: readonly ChecklistItem[];
}) {
  const { verdict, liquidationLabel } = result;
  const head = HEADLINE[verdict.closure.exposure];
  const closed = verdict.regime.regime === "CLOSED";
  return (
    <section
      className={`card verdict-card ${head.status}`}
      aria-labelledby="verdict-title"
      aria-live="polite"
    >
      <p className="eyebrow">
        <b>03</b> Pre-flight check ·{" "}
        {closed ? "this closure" : `next closure, ${etTime(verdict.closedPeriod.startUtc)}`}
      </p>
      <div className="verdict-head">
        <StatusMark status={head.status} />
        <div>
          <h2 id="verdict-title">{head.text}</h2>
          <p style={{ margin: 0 }} className="muted">
            {explain(result)}
          </p>
        </div>
      </div>
      <ul className="checklist" aria-label="Checklist">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById(item.target)
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              <StatusMark status={item.status} />
              <span className="title">{item.title}</span>
              <span className="small muted">{item.summary}</span>
              <span className="word" aria-hidden="true">
                {MARK[item.status].word}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="facts">
        <div className="fact">
          <div className="k">
            Liquidation price
            <Label kind={liquidationLabel} />
          </div>
          <div className="v">
            {verdict.liquidationPriceUsd ? usd(verdict.liquidationPriceUsd) : "None"}
          </div>
          <div className="n">
            {liquidationLabel === "MODELLED"
              ? "Phoenix's margin rules, this position alone"
              : "Phoenix's estimate, whole account"}
          </div>
        </div>
        <div className="fact">
          <div className="k">
            Distance
            <Label kind={liquidationLabel} />
          </div>
          <div className="v">
            {verdict.closure.adverseDistanceFraction
              ? pct(verdict.closure.adverseDistanceFraction)
              : "–"}
          </div>
          <div className="n">from the {closed ? "last real price" : "mark"}</div>
        </div>
        {verdict.effectiveLeverage && (
          <div className="fact">
            <div className="k">
              Your leverage
              <Label kind="MODELLED" />
            </div>
            <div className="v">{leverage(verdict.effectiveLeverage)}</div>
          </div>
        )}
        <div className="fact">
          <div className="k">
            Crossover
            <Label kind="MODELLED" />
          </div>
          <div className="v">{leverage(verdict.crossoverLeverage)}</div>
          <div className="n">liquidation enters the bounds above this</div>
        </div>
      </div>
    </section>
  );
}
