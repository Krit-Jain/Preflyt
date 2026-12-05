import { useState } from "react";
import { toVenueAccount, type TraderView, type VenueAccount } from "@preflyt/adapters";
import { loadSyntheticTraderView, loadTraderView, type DataMode } from "../data/source.js";

interface Props {
  readonly mode: DataMode;
  readonly equitySymbols: ReadonlySet<string>;
  /**
   * Called with an account that holds stock positions, or null when a lookup
   * starts or finds none. `synthetic` marks the invented example account.
   */
  readonly onAccount: (account: VenueAccount | null, synthetic: boolean) => void;
}

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; count: number; other: number; synthetic: boolean };

const PUBKEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Reads a public address's positions from Phoenix. Nothing is signed or stored. */
export function WalletLookup({ mode, equitySymbols, onAccount }: Props) {
  const [address, setAddress] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });

  function show(view: TraderView, synthetic: boolean) {
    const account = toVenueAccount(view);
    const stocks = account.positions.filter((p) => equitySymbols.has(p.symbol));
    setState({
      status: "done",
      count: stocks.length,
      other: account.positions.length - stocks.length,
      synthetic,
    });
    onAccount(stocks.length > 0 ? account : null, synthetic);
  }

  async function lookUp() {
    const trimmed = address.trim();
    if (!PUBKEY.test(trimmed)) {
      setState({ status: "error", message: "That is not a Solana address." });
      return;
    }
    setState({ status: "loading" });
    onAccount(null, false);
    try {
      const view = await loadTraderView(trimmed);
      if (view) show(view, false);
      else setState({ status: "error", message: "This address has no Phoenix account." });
    } catch {
      setState({ status: "error", message: "Phoenix did not answer. Try again in a moment." });
    }
  }

  async function tryExample() {
    setState({ status: "loading" });
    show(await loadSyntheticTraderView(), true);
  }

  return (
    <div>
      {mode === "LIVE" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void lookUp();
          }}
        >
          <div className="field">
            <label htmlFor="address">Solana wallet address</label>
            <div className="input">
              <input
                id="address"
                autoComplete="off"
                spellCheck={false}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Public address, e.g. from Phantom or Solflare"
              />
            </div>
            <span className="hint">
              Read-only: Preflyt reads public data and never asks to connect or sign.
            </span>
          </div>
          <button className="btn primary" type="submit" disabled={state.status === "loading"}>
            {state.status === "loading" ? "Reading Phoenix…" : "Look up positions"}
          </button>
        </form>
      ) : (
        <p className="small muted" style={{ marginTop: 0 }}>
          Wallet lookup needs live Phoenix data. Switch to Live at the top of the page.
        </p>
      )}
      <p className="small muted" style={{ margin: "14px 0 0" }}>
        No stock perps on Phoenix?{" "}
        <button
          className="link-button"
          type="button"
          onClick={() => void tryExample()}
          disabled={state.status === "loading"}
        >
          Try an invented example account
        </button>{" "}
        (labelled SYNTHETIC).
      </p>
      <div aria-live="polite" style={{ marginTop: 12 }}>
        {state.status === "error" && <p className="small">{state.message}</p>}
        {state.status === "done" && state.count === 0 && (
          <p className="small">
            No open stock or ETF positions
            {state.other > 0
              ? ` (${state.other} other position${state.other === 1 ? "" : "s"})`
              : ""}
            .
          </p>
        )}
        {state.status === "done" && state.count > 0 && (
          <p className="small muted">
            {state.count} stock position{state.count === 1 ? "" : "s"}{" "}
            {state.synthetic ? "in the invented example" : "read from Phoenix"}; see the account
            check.
          </p>
        )}
      </div>
    </div>
  );
}
