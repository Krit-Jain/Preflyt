import type { AccountPosition, VenueAccount } from "@preflyt/adapters";
import { Dec, type ClosureExposure } from "@preflyt/engine";
import type { MarketSnapshot } from "../data/source.js";
import { stressAtBounds, type BandOf } from "../model/account.js";
import { buildCheck } from "../model/check.js";
import type { ItemStatus } from "../model/checklist.js";
import { usd } from "../model/format.js";
import { marketSummary } from "../model/market.js";
import { Label } from "./Label.js";
import { StatusMark } from "./Verdict.js";

interface Props {
  readonly account: VenueAccount;
  readonly snapshot: MarketSnapshot;
  readonly at: Date;
  /** LIVE for a looked-up wallet; SYNTHETIC for the invented example. */
  readonly source: "LIVE" | "SYNTHETIC";
  readonly selected: AccountPosition | null;
  readonly onPick: (position: AccountPosition) => void;
}

const EXPOSURE: Record<ClosureExposure, { status: ItemStatus; word: string }> = {
  EXPOSED_DURING_CLOSURE: { status: "fail", word: "While closed" },
  EXPOSED_AT_REOPEN_ONLY: { status: "caution", word: "Reopen only" },
  ALREADY_LIQUIDATABLE: { status: "fail", word: "At liquidation" },
  NOT_LIQUIDATABLE_BY_PRICE: { status: "pass", word: "Not by price" },
};

const RISK_WORD: Record<string, string> = {
  healthy: "Healthy",
  unhealthy: "Unhealthy",
  underwater: "Underwater",
  zeroCollateralNoPositions: "No collateral",
};

/** The whole cross-margined account: every stock position at once, and all of them at their bounds. */
export function AccountPanel({ account, snapshot, at, source, selected, onPick }: Props) {
  const bands = new Map<string, BandOf>();
  for (const p of account.positions) {
    const summary = marketSummary(snapshot, p.symbol, at);
    if (summary) bands.set(p.symbol, summary);
  }
  const stress = stressAtBounds(account, bands);
  const stockPositions = account.positions.filter((p) => bands.has(p.symbol));

  return (
    <section className="card" id="account" aria-labelledby="account-title">
      <p className="eyebrow" id="account-title">
        Account · all stock positions together
      </p>
      <div className="facts" style={{ marginBottom: 18 }}>
        <div className="fact">
          <div className="k">
            Phoenix risk state <Label kind={source} />
          </div>
          <div className="v">{RISK_WORD[account.riskState] ?? account.riskState}</div>
        </div>
        <div className="fact">
          <div className="k">
            Effective collateral <Label kind={source} />
          </div>
          <div className="v">{usd(stress.equityNowUsd)}</div>
        </div>
        <div className="fact">
          <div className="k">
            Maintenance <Label kind={source} />
          </div>
          <div className="v">{usd(stress.maintenanceNowUsd)}</div>
        </div>
      </div>

      {stress.lines.length > 0 && (
        <div className={`stress ${stress.holds ? "pass" : "fail"}`}>
          <StatusMark status={stress.holds ? "pass" : "fail"} />
          <div>
            <p className="stress-title">
              {stress.holds
                ? "Stays above maintenance with every stock position at its worst bound"
                : "Falls to maintenance with every stock position at its worst bound"}{" "}
              <Label kind="MODELLED" />
            </p>
            <p className="small muted" style={{ margin: 0 }}>
              Cross margin shares one pool of collateral, and while the market is closed every stock
              perp is bounded at once. Moving all {stress.lines.length} to the bound against them
              together leaves equity of{" "}
              <strong className="num">{usd(stress.equityAtBoundsUsd)}</strong> against maintenance
              of <strong className="num">{usd(stress.maintenanceAtBoundsUsd)}</strong>
              {stress.holds
                ? ", so the closed-market mark alone cannot liquidate the account."
                : ": the closed-market mark can liquidate the account even if no single position's liquidation price is inside its bounds."}
              {stress.unpriced.length > 0 &&
                ` ${stress.unpriced.join(", ")} ${stress.unpriced.length === 1 ? "is" : "are"} not a stock perp and stay${stress.unpriced.length === 1 ? "s" : ""} at today's price.`}
            </p>
          </div>
        </div>
      )}

      <table style={{ marginTop: 14 }}>
        <thead>
          <tr>
            <th>Position</th>
            <th className="r">
              Liquidation <Label kind={source} />
            </th>
            <th className="r">Stop loss</th>
            <th className="r">Can be liquidated</th>
          </tr>
        </thead>
        <tbody>
          {stockPositions.map((p) => {
            const outcome = buildCheck(
              snapshot,
              p.symbol,
              { kind: "wallet", position: p, synthetic: source === "SYNTHETIC" },
              at,
            );
            const exposure = outcome.ok ? EXPOSURE[outcome.result.verdict.closure.exposure] : null;
            const current = selected?.symbol === p.symbol && selected.side === p.side;
            return (
              <tr
                key={`${p.symbol}-${p.side}`}
                className={`clickable${current ? " current" : ""}`}
                tabIndex={0}
                aria-current={current ? "true" : undefined}
                onClick={() => onPick(p)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onPick(p);
                  }
                }}
              >
                <td>
                  <strong>{p.symbol}</strong>{" "}
                  <span className="small muted">
                    {p.side} {p.sizeBase} @ {usd(new Dec(p.entryPriceUsd))}
                  </span>
                </td>
                <td className="r num">
                  {p.liquidationPriceUsd ? usd(new Dec(p.liquidationPriceUsd)) : "none"}
                </td>
                <td className="r num">
                  {p.stopLossPriceUsd ? usd(new Dec(p.stopLossPriceUsd)) : "–"}
                </td>
                <td className="r">
                  {exposure ? (
                    <span className="exposure">
                      <StatusMark status={exposure.status} /> {exposure.word}
                    </span>
                  ) : (
                    <span className="small muted">No estimate</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="small faint" style={{ margin: "10px 0 0" }}>
        Choose a position for its full check. The worst-bound test uses Phoenix&apos;s maintenance
        figures scaled with price, and today&apos;s collateral; it is a model, not Phoenix&apos;s
        own calculation.
      </p>
    </section>
  );
}
