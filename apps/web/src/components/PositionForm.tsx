import type { Side } from "@preflyt/engine";
import type { PositionDraft } from "../model/check.js";
import { crossoverFor } from "../model/explore.js";
import type { MarketSummary } from "../model/market.js";
import { plain } from "../model/share.js";

interface Props {
  readonly draft: PositionDraft;
  readonly onDraft: (draft: PositionDraft) => void;
  readonly errors: Partial<Record<keyof PositionDraft, string>>;
  readonly summary: MarketSummary | null;
}

function NumberField(props: {
  id: keyof PositionDraft;
  label: string;
  affix: string;
  value: string;
  error: string | undefined;
  hint?: string | undefined;
  onChange: (value: string) => void;
  onReset?: (() => void) | undefined;
}) {
  const note = props.error ? `${props.id}-error` : props.hint ? `${props.id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <div className="input" aria-invalid={Boolean(props.error)}>
        {props.affix === "$" && <span className="affix">$</span>}
        <input
          id={props.id}
          inputMode="decimal"
          autoComplete="off"
          value={props.value}
          aria-invalid={Boolean(props.error)}
          aria-describedby={note}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {props.affix !== "$" && <span className="affix">{props.affix}</span>}
        {props.onReset && (
          <button
            type="button"
            className="btn small"
            style={{ marginRight: 6 }}
            onClick={props.onReset}
          >
            Use last
          </button>
        )}
      </div>
      {props.error ? (
        <span className="error" id={`${props.id}-error`}>
          {props.error}
        </span>
      ) : (
        props.hint && (
          <span className="hint" id={`${props.id}-hint`}>
            {props.hint}
          </span>
        )
      )}
    </div>
  );
}

function LeverageSlider({
  draft,
  summary,
  onChange,
}: {
  draft: PositionDraft;
  summary: MarketSummary;
  onChange: (v: string) => void;
}) {
  const max = Number(summary.maxLeverage.toString());
  const crossover = Number(crossoverFor(summary, draft.side).toString());
  const value = Math.min(max, Math.max(1, Number(draft.leverage) || 1));
  const at = (v: number) => ((v - 1) / (max - 1)) * 100;
  const red = crossover < max ? at(crossover) : 100;
  const track = `linear-gradient(90deg, var(--ink) 0 ${at(value)}%, var(--rule-strong) ${at(value)}% ${red}%, var(--critical-tint) ${red}% 100%)`;
  return (
    <div className="slider" style={{ ["--track" as string]: track }}>
      {crossover < max && (
        <span
          className="marker"
          style={{ left: `${red}%` }}
          title="Above this, liquidation is inside the closed-market bounds"
        >
          {crossover.toFixed(1)}x crossover
        </span>
      )}
      <input
        type="range"
        min={1}
        max={max}
        step={0.5}
        value={value}
        aria-label="Leverage"
        aria-valuetext={`${value}x${value > crossover ? ", above the crossover" : ""}`}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="scale">
        <span>1x</span>
        <span>{max}x</span>
      </div>
      <p className="hint" style={{ margin: "8px 0 0" }}>
        {crossover < max
          ? `Above ${crossover.toFixed(1)}x, a new ${draft.side} at the last real price has its liquidation inside the bounds: reachable while the market is closed.`
          : `On this market every allowed leverage keeps a new ${draft.side}'s liquidation outside the bounds.`}
      </p>
    </div>
  );
}

const SIDES: Side[] = ["long", "short"];

export function PositionForm({ draft, onDraft, errors, summary }: Props) {
  const set = (patch: Partial<PositionDraft>) => onDraft({ ...draft, ...patch });
  return (
    <form onSubmit={(e) => e.preventDefault()} aria-label="Position">
      <div className="seg block" role="group" aria-label="Side" style={{ marginBottom: 14 }}>
        {SIDES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={draft.side === s}
            onClick={() => set({ side: s })}
          >
            {s === "long" ? "Long" : "Short"}
          </button>
        ))}
      </div>
      <NumberField
        id="entryPriceUsd"
        label="Entry price"
        affix="$"
        value={draft.entryPriceUsd}
        error={errors.entryPriceUsd}
        onChange={(v) => set({ entryPriceUsd: v })}
        onReset={summary ? () => set({ entryPriceUsd: plain(summary.referenceUsd, 2) }) : undefined}
      />
      <NumberField
        id="positionUsd"
        label="Position value"
        affix="$"
        value={draft.positionUsd}
        error={errors.positionUsd}
        onChange={(v) => set({ positionUsd: v })}
      />
      <NumberField
        id="leverage"
        label="Leverage"
        affix="x"
        value={draft.leverage}
        error={errors.leverage}
        onChange={(v) => set({ leverage: v })}
      />
      {summary && Number(summary.maxLeverage.toString()) > 1 && (
        <LeverageSlider draft={draft} summary={summary} onChange={(v) => set({ leverage: v })} />
      )}
    </form>
  );
}
