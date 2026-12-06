import { useEffect, useState } from "react";
import type { Scenario } from "@preflyt/engine";
import { loadAllClosureDatasets } from "../data/history.js";
import { scenariosFrom } from "../model/replay.js";

// Every market's history is needed to replay an account; load it once per page.
let pending: Promise<Scenario[]> | null = null;

export function useScenarios(): Scenario[] | "loading" {
  const [scenarios, setScenarios] = useState<Scenario[] | "loading">("loading");
  useEffect(() => {
    let current = true;
    pending ??= loadAllClosureDatasets().then(scenariosFrom);
    void pending.then((s) => current && setScenarios(s));
    return () => {
      current = false;
    };
  }, []);
  return scenarios;
}
