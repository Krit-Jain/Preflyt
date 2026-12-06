import { useEffect, useState } from "react";
import type { Orderbook } from "@preflyt/adapters";
import { loadLiveOrderbook } from "../data/impact.js";

export type BookState =
  | { readonly status: "off" }
  | { readonly status: "loading" }
  | { readonly status: "error" }
  | { readonly status: "ready"; readonly book: Orderbook; readonly at: Date };

// Phoenix's price follows its book over minutes; a minute between reads is enough.
const REFRESH_MS = 60_000;

/** The live book of one market while `enabled`, refreshed every minute. */
export function useOrderbook(symbol: string, enabled: boolean): BookState {
  const [state, setState] = useState<BookState>({ status: enabled ? "loading" : "off" });
  useEffect(() => {
    if (!enabled) {
      setState({ status: "off" });
      return;
    }
    let current = true;
    setState({ status: "loading" });
    const read = () =>
      loadLiveOrderbook(symbol).then(
        (book) => current && setState({ status: "ready", book, at: new Date() }),
        () => current && setState({ status: "error" }),
      );
    void read();
    const timer = setInterval(() => void read(), REFRESH_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [symbol, enabled]);
  return state;
}
