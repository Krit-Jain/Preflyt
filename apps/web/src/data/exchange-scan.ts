import { toVenueAccounts, type TraderState } from "@preflyt/adapters";
import { checkAgainstPhoenix, marginTiersOf, type MarginAgreement } from "../model/agreement.js";
import { summarizeExchange, type ExchangeSummary } from "../model/exchange.js";
import { scenariosFrom } from "../model/replay.js";
import { loadAllClosureDatasets } from "./history.js";
import { loadLiveSnapshot } from "./source.js";

export interface ScanResult {
  /** When Phoenix's markets were read for the bounds. */
  readonly snapshotAt: string;
  readonly summary: ExchangeSummary;
  /** Preflyt's margin model against Phoenix's own figures on the same positions. */
  readonly agreement: MarginAgreement;
}

/**
 * Entry point for `pnpm scan:exchange`: runs the app's own model over many
 * traders' states. Not imported by the app; it is loaded through Vite so the
 * fixtures resolve as they do in the browser.
 */
export async function summarizeTraderStates(states: readonly TraderState[]): Promise<ScanResult> {
  const snapshot = await loadLiveSnapshot();
  const scenarios = scenariosFrom(await loadAllClosureDatasets());
  const decimals = (symbol: string) =>
    snapshot.markets.find((m) => m.symbol === symbol)?.baseLotsDecimals;
  const accounts = states.flatMap((s) => toVenueAccounts(s, decimals));
  const at = new Date(snapshot.retrievedAt);
  const tiers = new Map(
    snapshot.markets.flatMap((m) => {
      const t = marginTiersOf(m);
      return t ? [[m.symbol, t] as const] : [];
    }),
  );
  return {
    snapshotAt: snapshot.retrievedAt,
    summary: summarizeExchange(accounts, snapshot, scenarios, at),
    agreement: checkAgainstPhoenix(accounts, snapshot.riskFactors, tiers),
  };
}
