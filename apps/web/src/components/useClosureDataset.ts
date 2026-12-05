import { useEffect, useState } from "react";
import { loadClosureDataset } from "../data/history.js";
import type { ClosureDataset } from "../model/history.js";

export type DatasetState = ClosureDataset | null | "loading";

/** The market's closure history, loaded on demand; null when there is none. */
export function useClosureDataset(symbol: string): DatasetState {
  const [state, setState] = useState<DatasetState>("loading");
  useEffect(() => {
    let current = true;
    setState("loading");
    loadClosureDataset(symbol).then(
      (d) => current && setState(d),
      () => current && setState(null),
    );
    return () => {
      current = false;
    };
  }, [symbol]);
  return state;
}
