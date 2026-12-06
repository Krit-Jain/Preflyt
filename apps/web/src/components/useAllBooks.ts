import { useEffect, useState } from "react";
import type { Orderbook } from "@preflyt/adapters";
import { loadLiveOrderbook } from "../data/impact.js";

// Phoenix's API limits request bursts; one book a second reads all 52 in about a minute.
const PAUSE_MS = 1_100;

export interface AllBooks {
  readonly books: ReadonlyMap<string, Orderbook>;
  readonly done: number;
  readonly total: number;
  readonly running: boolean;
}

/** Reads every market's live book one at a time once `start` is true. */
export function useAllBooks(symbols: readonly string[], start: boolean): AllBooks {
  const [books, setBooks] = useState<ReadonlyMap<string, Orderbook>>(new Map());
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const key = symbols.join(",");

  useEffect(() => {
    if (!start) return;
    let current = true;
    setRunning(true);
    setDone(0);
    void (async () => {
      for (const symbol of key.split(",")) {
        if (!current) return;
        try {
          const book = await loadLiveOrderbook(symbol);
          if (current) setBooks((m) => new Map(m).set(symbol, book));
        } catch {
          // A market whose book fails keeps an empty cell; the others continue.
        }
        if (current) setDone((d) => d + 1);
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      }
      if (current) setRunning(false);
    })();
    return () => {
      current = false;
    };
  }, [key, start]);

  return { books, done, total: symbols.length, running };
}
