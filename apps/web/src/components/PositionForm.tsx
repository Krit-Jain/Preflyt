import { Dec, type Side } from "@preflyt/engine";
import type { PositionDraft } from "../model/check.js";
import { crossoverFor } from "../model/explore.js";
import { pct, usd } from "../model/format.js";
import type { MarketSummary } from "../model/market.js";
import type { OrderDraft, OrderErrors, TwapWindow } from "../model/order.js";
import { plain } from "../model/share.js";
import { ORDER_NOTE, OrderKindPicker, ScaleFields, TwapFields } from "./OrderFields.js";

interface Props {
  readonly draft: PositionDraft;
  readonly onDraft: (draft: PositionDraft) => void;
  readonly errors: Partial<Record<keyof PositionDraft, string>>;
  readonly summary: MarketSummary | null;
  readonly symbol: string;
  readonly order: OrderDraft;
  readonly onOrder: (patch: Partial<OrderDraft>) => void;
  readonly orderErrors: OrderErrors;
  readonly twap: TwapWindow | null;
}

const ENTRY_LABEL = {
  market: "Expected price",
  limit: "Limit price",
  scale: "",
  twap: "Expected average price",
} as const;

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

/** Phoenix's opening fee for this value, from its published rates; paid from collateral. */
function feeHint(
  kind: OrderDraft["kind"],
  value: string,
  summary: MarketSummary,
): string | undefined {
  if (!/^\d+(\.\d+)?$/.test(value.trim())) return undefined;
  const v = new Dec(value.trim());
  const taker = `${pct(summary.takerFeeFraction, 3)} taker fee: ${usd(v.times(summary.takerFeeFraction))}`;
  const note = "paid from collateral, not included in the liquidation price";
  return kind === "limit"
    ? `${pct(summary.makerFeeFraction, 3)} maker fee if it rests (${usd(v.times(summary.makerFeeFraction))}), or the ${taker} if it fills at once; ${note}.`
    : `${taker[0]?.toUpperCase()}${taker.slice(1)}, ${note}.`;
}

export function PositionForm({
  draft,
  onDraft,
  errors,
  summary,
  symbol,
  order,
  onOrder,
  orderErrors,
  twap,
}: Props) {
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
      <OrderKindPicker kind={order.kind} onKind={(kind) => onOrder({ kind })} />
      <p className="hint" style={{ margin: "0 0 14px" }}>
        {ORDER_NOTE[order.kind]}
      </p>
      {order.kind === "scale" ? (
        <ScaleFields order={order} errors={orderErrors} onOrder={onOrder} symbol={symbol} />
      ) : (
        <>
          <NumberField
            id="entryPriceUsd"
            label={ENTRY_LABEL[order.kind]}
            affix="$"
            value={draft.entryPriceUsd}
            error={errors.entryPriceUsd}
            onChange={(v) => set({ entryPriceUsd: v })}
            onReset={
              summary ? () => set({ entryPriceUsd: plain(summary.referenceUsd, 2) }) : undefined
            }
          />
          <NumberField
            id="positionUsd"
            label={order.kind === "twap" ? "Total value" : "Position value"}
            affix="$"
            value={draft.positionUsd}
            error={errors.positionUsd}
            hint={summary ? feeHint(order.kind, draft.positionUsd, summary) : undefined}
            onChange={(v) => set({ positionUsd: v })}
          />
        </>
      )}
      {order.kind === "twap" && <TwapFields order={order} onOrder={onOrder} window={twap} />}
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
