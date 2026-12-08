import type { OrderDraft, OrderErrors, OrderKind, TwapWindow } from "../model/order.js";
import { etTime } from "../model/format.js";

const KINDS: { kind: OrderKind; label: string }[] = [
  { kind: "market", label: "Market" },
  { kind: "limit", label: "Limit" },
  { kind: "scale", label: "Scale" },
  { kind: "twap", label: "TWAP" },
];

/** What the check reads from each order type, in one line. */
export const ORDER_NOTE: Record<OrderKind, string> = {
  market: "Checked at the price you expect to fill at. Phoenix's form shows it as Expected Price.",
  limit:
    "Checked as if the order fills at your limit price. Until it fills there is no position to liquidate.",
  scale:
    "Phoenix's ladder for these settings. The check reads the position once every order fills; the Scale order card shows each partial fill.",
  twap: "Checked at the average price you expect. Slices that run while the market is closed fill at Phoenix's own book price, inside the bounds.",
};

function Field(props: {
  id: keyof OrderDraft;
  label: string;
  affix: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}) {
  const id = `order-${props.id}`;
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <div className="input" aria-invalid={Boolean(props.error)}>
        {props.affix === "$" && <span className="affix">$</span>}
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={props.value}
          aria-invalid={Boolean(props.error)}
          aria-describedby={props.error ? `${id}-error` : undefined}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {props.affix !== "$" && <span className="affix">{props.affix}</span>}
      </div>
      {props.error && (
        <span className="error" id={`${id}-error`}>
          {props.error}
        </span>
      )}
    </div>
  );
}

export function OrderKindPicker({
  kind,
  onKind,
}: {
  kind: OrderKind;
  onKind: (kind: OrderKind) => void;
}) {
  return (
    <div className="seg block" role="group" aria-label="Order type" style={{ marginBottom: 8 }}>
      {KINDS.map((k) => (
        <button
          key={k.kind}
          type="button"
          aria-pressed={kind === k.kind}
          onClick={() => onKind(k.kind)}
        >
          {k.label}
        </button>
      ))}
    </div>
  );
}

export function ScaleFields({
  order,
  errors,
  onOrder,
  symbol,
}: {
  order: OrderDraft;
  errors: OrderErrors;
  onOrder: (patch: Partial<OrderDraft>) => void;
  symbol: string;
}) {
  return (
    <>
      <div className="row2">
        <Field
          id="lowerUsd"
          label="Min price"
          affix="$"
          value={order.lowerUsd}
          error={errors.lowerUsd}
          onChange={(v) => onOrder({ lowerUsd: v })}
        />
        <Field
          id="upperUsd"
          label="Max price"
          affix="$"
          value={order.upperUsd}
          error={errors.upperUsd}
          onChange={(v) => onOrder({ upperUsd: v })}
        />
      </div>
      <Field
        id="sizeBase"
        label="Order size"
        affix={symbol}
        value={order.sizeBase}
        error={errors.sizeBase}
        onChange={(v) => onOrder({ sizeBase: v })}
      />
      <Field
        id="count"
        label="Order count"
        affix="orders"
        value={order.count}
        error={errors.count}
        onChange={(v) => onOrder({ count: v })}
      />
      <div className="row2">
        <Field
          id="priceBiasPct"
          label="Price distribution"
          affix="%"
          value={order.priceBiasPct}
          error={errors.priceBiasPct}
          onChange={(v) => onOrder({ priceBiasPct: v })}
        />
        <Field
          id="sizeBiasPct"
          label="Amount distribution"
          affix="%"
          value={order.sizeBiasPct}
          error={errors.sizeBiasPct}
          onChange={(v) => onOrder({ sizeBiasPct: v })}
        />
      </div>
    </>
  );
}

export function TwapFields({
  order,
  onOrder,
  window,
}: {
  order: OrderDraft;
  onOrder: (patch: Partial<OrderDraft>) => void;
  window: TwapWindow | null;
}) {
  return (
    <>
      <Field
        id="twapMinutes"
        label="Running time"
        affix="min"
        value={order.twapMinutes}
        error={window ? undefined : "Enter a running time above zero."}
        onChange={(v) => onOrder({ twapMinutes: v })}
      />
      {window && (
        <p className="hint" style={{ margin: "-4px 0 12px" }}>
          Started now, it ends at {etTime(window.endsAt)}.{" "}
          {window.closedMinutes === 0
            ? "None of it runs while the market is closed."
            : window.closedMinutes >= window.totalMinutes
              ? "All of it runs while the market is closed: every slice fills against Phoenix's own book."
              : `${window.closedMinutes} of its ${window.totalMinutes} minutes run while the market is closed: those slices fill against Phoenix's own book.`}
        </p>
      )}
    </>
  );
}
