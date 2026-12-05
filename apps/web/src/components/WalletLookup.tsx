import { useState } from "react";
import { toVenuePositions, type VenuePosition } from "@preflyt/adapters";
import { Dec } from "@preflyt/engine";
import { loadTraderView, type DataMode } from "../data/source.js";
import { usd } from "../model/format.js";

interface Props {
  readonly mode: DataMode;
  readonly equitySymbols: ReadonlySet<string>;
  readonly selected: VenuePosition | null;
  readonly onPick: (position: VenuePosition) => void;
}

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; positions: VenuePosition[]; other: number };

const PUBKEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Reads a public address's positions from Phoenix. Nothing is signed or stored. */
export function WalletLookup({ mode, equitySymbols, selected, onPick }: Props) {
  const [address, setAddress] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });

  if (mode !== "LIVE")
    return (
      <p className="small muted">
        Wallet lookup needs live Phoenix data. Switch to Live at the top of the page.
      </p>
    );

  async function lookUp() {
    const trimmed = address.trim();
    if (!PUBKEY.test(trimmed)) {
      setState({ status: "error", message: "That is not a Solana address." });
      return;
    }
    setState({ status: "loading" });
    try {
      const view = await loadTraderView(trimmed);
      if (!view) {
        setState({ status: "error", message: "This address has no Phoenix account." });
        return;
      }
      const all = toVenuePositions(view);
      const positions = all.filter((p) => equitySymbols.has(p.symbol));
      setState({ status: "done", positions, other: all.length - positions.length });
      const first = positions[0];
      if (first) onPick(first);
    } catch {
      setState({ status: "error", message: "Phoenix did not answer. Try again in a moment." });
    }
  }

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void lookUp();
        }}
      >
        <div className="field">
          <label htmlFor="address">Solana wallet address</label>
          <input
            id="address"
            autoComplete="off"
            spellCheck={false}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Public address, e.g. from Phantom or Solflare"
          />
          <span className="small muted">
            Read-only: Preflyt reads public data and never asks to connect or sign.
          </span>
        </div>
        <button className="button" type="submit" disabled={state.status === "loading"}>
          {state.status === "loading" ? "Reading Phoenix…" : "Look up positions"}
        </button>
      </form>
      <div aria-live="polite" style={{ marginTop: 12 }}>
        {state.status === "error" && <p className="small">{state.message}</p>}
        {state.status === "done" && state.positions.length === 0 && (
          <p className="small">
            No open stock or ETF positions
            {state.other > 0
              ? ` (${state.other} other position${state.other === 1 ? "" : "s"})`
              : ""}
            .
          </p>
        )}
        {state.status === "done" && state.positions.length > 0 && (
          <div
            className="segmented"
            style={{ gridTemplateColumns: "1fr" }}
            role="group"
            aria-label="Positions"
          >
            {state.positions.map((p) => (
              <button
                key={`${p.symbol}-${p.side}`}
                type="button"
                aria-pressed={selected?.symbol === p.symbol && selected.side === p.side}
                onClick={() => onPick(p)}
              >
                {p.symbol} {p.side} · {p.sizeBase} @ {usd(new Dec(p.entryPriceUsd))}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
