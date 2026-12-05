import type { Side } from "@preflyt/engine";
import type { PositionDraft } from "../model/check.js";

interface Props {
  readonly draft: PositionDraft;
  readonly onDraft: (draft: PositionDraft) => void;
  readonly errors: Partial<Record<keyof PositionDraft, string>>;
  readonly maxLeverage: string | null;
}

const SIDES: { value: Side; label: string }[] = [
  { value: "long", label: "Long" },
  { value: "short", label: "Short" },
];

function Field(props: {
  id: keyof PositionDraft;
  label: string;
  value: string;
  error: string | undefined;
  hint?: string;
  onChange: (value: string) => void;
}) {
  const describedBy = props.error
    ? `${props.id}-error`
    : props.hint
      ? `${props.id}-hint`
      : undefined;
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <input
        id={props.id}
        inputMode="decimal"
        autoComplete="off"
        value={props.value}
        aria-invalid={Boolean(props.error)}
        aria-describedby={describedBy}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.error ? (
        <span className="error" id={`${props.id}-error`}>
          {props.error}
        </span>
      ) : (
        props.hint && (
          <span className="small muted" id={`${props.id}-hint`}>
            {props.hint}
          </span>
        )
      )}
    </div>
  );
}

/** Asks the way an order form does: side, price, position value and leverage. */
export function PositionForm({ draft, onDraft, errors, maxLeverage }: Props) {
  const set = (patch: Partial<PositionDraft>) => onDraft({ ...draft, ...patch });
  return (
    <form onSubmit={(e) => e.preventDefault()} aria-label="Position">
      <div className="segmented" role="group" aria-label="Side">
        {SIDES.map((s) => (
          <button
            key={s.value}
            type="button"
            aria-pressed={draft.side === s.value}
            onClick={() => set({ side: s.value })}
          >
            {s.label}
          </button>
        ))}
      </div>
      <Field
        id="entryPriceUsd"
        label="Entry price (USD)"
        value={draft.entryPriceUsd}
        error={errors.entryPriceUsd}
        onChange={(v) => set({ entryPriceUsd: v })}
      />
      <Field
        id="positionUsd"
        label="Position value (USD)"
        value={draft.positionUsd}
        error={errors.positionUsd}
        onChange={(v) => set({ positionUsd: v })}
      />
      <Field
        id="leverage"
        label="Leverage"
        value={draft.leverage}
        error={errors.leverage}
        {...(maxLeverage ? { hint: `Up to ${maxLeverage}x on this market.` } : {})}
        onChange={(v) => set({ leverage: v })}
      />
    </form>
  );
}
