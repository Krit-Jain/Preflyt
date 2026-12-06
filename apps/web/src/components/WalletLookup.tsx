import { useState } from "react";
import {
  toVenueAccounts,
  type MarketView,
  type TraderState,
  type VenueAccount,
} from "@preflyt/adapters";
import { loadSyntheticTraderState, loadTraderStates, type DataMode } from "../data/source.js";

interface Props {
  readonly mode: DataMode;
  /** The stock perp markets; positions elsewhere are named but not checked. */
  readonly markets: readonly MarketView[];
  /**
   * Called with the margin accounts that hold stock positions (empty when a
   * lookup starts or finds none). `synthetic` marks the invented example.
   */
  readonly onAccounts: (accounts: readonly VenueAccount[], synthetic: boolean) => void;
}

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; count: number; other: number; synthetic: boolean };

const PUBKEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Reads a public address's positions from Phoenix. Nothing is signed or stored. */
export function WalletLookup({ mode, markets, onAccounts }: Props) {
  const [address, setAddress] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });

  function show(states: readonly TraderState[], synthetic: boolean) {
    const decimals = (symbol: string) => markets.find((m) => m.symbol === symbol)?.baseLotsDecimals;
    const all = states.flatMap((state) => toVenueAccounts(state, decimals));
    const withStocks = all.filter((a) => a.positions.length > 0);
    const count = withStocks.reduce((n, a) => n + a.positions.length, 0);
    const other = all.reduce((n, a) => n + a.otherSymbols.length, 0);
    setState({ status: "done", count, other, synthetic });
    onAccounts(withStocks, synthetic);
  }

  async function lookUp() {
    const trimmed = address.trim();
    if (!PUBKEY.test(trimmed)) {
      setState({ status: "error", message: "That is not a Solana address." });
      return;
    }
    setState({ status: "loading" });
    onAccounts([], false);
    try {
      const states = await loadTraderStates(trimmed);
      if (states.length > 0) show(states, false);
      else setState({ status: "error", message: "This address has no Phoenix account." });
    } catch {
      setState({ status: "error", message: "Phoenix did not answer. Try again in a moment." });
    }
  }

  async function tryExample() {
    setState({ status: "loading" });
    show([await loadSyntheticTraderState()], true);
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
