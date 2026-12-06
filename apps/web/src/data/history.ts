import type { ClosureDataset } from "../model/history.js";

// One lazily loaded chunk per market, so the page only downloads the history it shows.
const files = import.meta.glob<ClosureDataset>(
  "../../../../fixtures/history/phoenix-closures/*.json",
  { import: "default" },
);

export async function loadClosureDataset(symbol: string): Promise<ClosureDataset | null> {
  const entry = Object.entries(files).find(([path]) => path.endsWith(`/${symbol}.json`));
  return entry ? entry[1]() : null;
}

/** Every market's closures, for the all-markets board. */
export async function loadAllClosureDatasets(): Promise<ClosureDataset[]> {
  return Promise.all(Object.values(files).map((load) => load()));
}
