import type { MarketView } from "@preflyt/adapters";
import type { DataMode } from "../data/source.js";
import { etTime, localTime, pct, until, usd, duration } from "../model/format.js";
import type { MarketSummary } from "../model/market.js";
import { Label } from "./Label.js";

interface Props {
  readonly markets: readonly MarketView[];
  readonly symbol: string;
  readonly onSymbol: (symbol: string) => void;
  readonly summary: MarketSummary | null;
  readonly mode: DataMode;
  readonly now: Date;
}

export function MarketPanel({ markets, symbol, onSymbol, summary, mode, now }: Props) {
  const closed = summary?.regime.regime === "CLOSED";
  const period = summary?.closedPeriod;
  return (
    <section className="panel" aria-labelledby="market-title">
      <div className="field">
        <label htmlFor="market" id="market-title">
          Market
        </label>
        <select id="market" value={symbol} onChange={(e) => onSymbol(e.target.value)}>
          {markets.map((m) => (
            <option key={m.symbol} value={m.symbol}>
              {m.symbol} · {m.metadata?.name ?? m.symbol}
            </option>
          ))}
        </select>
      </div>
      {summary && period && (
        <>
          <p className="small" style={{ margin: "0 0 12px" }}>
            {closed ? (
              <>
                <strong>Market closed.</strong> Phoenix is pricing {summary.symbol} from its own
                order book until it reopens {etTime(period.reopenUtc)} (
                {until(period.reopenUtc, now)}).
              </>
            ) : (
              <>
                <strong>Market open.</strong> Next closure {etTime(period.startUtc)} (
                {until(period.startUtc, now)}), lasting {duration(period.durationMs)}.
              </>
            )}
          </p>
          <p className="small muted" style={{ margin: "-8px 0 14px" }}>
            Your time: {localTime(closed ? period.reopenUtc : period.startUtc)}
          </p>
          <div className="facts">
            <div className="fact">
              <div className="k">
                {closed ? "Last real-market price" : "Mark price"}
                <Label kind={mode} />
              </div>
              <div className="v num">{usd(summary.referenceUsd)}</div>
            </div>
            <div className="fact">
              <div className="k">
                {closed ? "Closed-market bounds" : "Bounds when it closes"}
                <Label kind={summary.boundSource === "venue-band" ? mode : "MODELLED"} />
              </div>
              <div className="v num">±{pct(summary.boundFraction)}</div>
              <div className="small muted num">
                {usd(summary.bandMinUsd)} to {usd(summary.bandMaxUsd)}
              </div>
            </div>
            <div className="fact">
              <div className="k">
                Mark price now
                <Label kind={mode} />
              </div>
              <div className="v num">{usd(summary.markUsd)}</div>
            </div>
            <div className="fact">
              <div className="k">
                Maximum leverage
                <Label kind={mode} />
              </div>
              <div className="v num">{summary.maxLeverage.toString()}x</div>
            </div>
          </div>
          {!closed && (
            <p className="small muted" style={{ margin: "12px 0 0" }}>
              While open, the bounds shown are Phoenix&apos;s documented rule (1 / maximum leverage)
              around the current mark; Phoenix sets the real band from the last price at the close.
            </p>
          )}
        </>
      )}
    </section>
  );
}
