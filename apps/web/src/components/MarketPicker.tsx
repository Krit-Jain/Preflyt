import { useEffect, useMemo, useRef, useState } from "react";
import type { MarketView } from "@preflyt/adapters";
import type { DataMode } from "../data/source.js";
import { pct, usd } from "../model/format.js";
import type { MarketSummary } from "../model/market.js";
import { Label } from "./Label.js";

interface Props {
  readonly markets: readonly MarketView[];
  readonly symbol: string;
  readonly onSymbol: (symbol: string) => void;
  readonly summary: MarketSummary | null;
  readonly mode: DataMode;
}

const nameOf = (m: MarketView) => m.metadata?.name ?? m.symbol;

export function MarketPicker({ markets, symbol, onSymbol, summary, mode }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const featured = useMemo(
    () => markets.filter((m) => m.metadata?.classifications?.includes("featured")),
    [markets],
  );
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? markets.filter(
          (m) => m.symbol.toLowerCase().includes(q) || nameOf(m).toLowerCase().includes(q),
        )
      : markets;
  }, [markets, query]);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  function choose(next: string) {
    onSymbol(next);
    setOpen(false);
    setQuery("");
  }

  const current = markets.find((m) => m.symbol === symbol);
  return (
    <section className="card" aria-labelledby="market-title">
      <p className="eyebrow" id="market-title">
        <b>01</b> Market
      </p>
      <div className="picker" ref={box}>
        <button
          className="picker-button"
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className="ticker">{symbol}</span>
          <span className="muted" style={{ flex: 1 }}>
            {current ? nameOf(current) : ""}
          </span>
          <span aria-hidden="true" className="faint">
            ▾
          </span>
        </button>
        {open && (
          <div className="picker-pop">
            <input
              autoFocus
              placeholder={`Search ${markets.length} stock and ETF perps`}
              value={query}
              aria-label="Search markets"
              aria-controls="market-list"
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, matches.length - 1));
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                }
                if (e.key === "Enter") {
                  const m = matches[active];
                  if (m) choose(m.symbol);
                }
                if (e.key === "Escape") setOpen(false);
              }}
            />
            <ul className="picker-list" role="listbox" id="market-list" aria-label="Markets">
              {matches.map((m, i) => (
                <li
                  key={m.symbol}
                  role="option"
                  aria-selected={i === active}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => choose(m.symbol)}
                >
                  <span className="ticker" style={{ fontSize: 14, width: 52 }}>
                    {m.symbol}
                  </span>
                  <span className="muted small">{nameOf(m)}</span>
                </li>
              ))}
              {matches.length === 0 && (
                <li className="muted small">No market matches “{query}”.</li>
              )}
            </ul>
          </div>
        )}
      </div>
      {featured.length > 0 && (
        <div className="chips" role="group" aria-label="Featured on Phoenix">
          {featured.map((m) => (
            <button
              key={m.symbol}
              type="button"
              className="chip"
              aria-pressed={m.symbol === symbol}
              onClick={() => choose(m.symbol)}
            >
              {m.symbol}
            </button>
          ))}
        </div>
      )}
      {summary && (
        <div className="facts" style={{ marginTop: 16 }}>
          <div className="fact">
            <div className="k">
              {summary.regime.regime === "CLOSED" ? "Last real price" : "Mark price"}
              <Label kind={mode} />
            </div>
            <div className="v">{usd(summary.referenceUsd)}</div>
          </div>
          <div className="fact">
            <div className="k">
              Bounds
              <Label kind={summary.boundSource === "venue-band" ? mode : "MODELLED"} />
            </div>
            <div className="v">±{pct(summary.boundFraction)}</div>
            <div className="n num">
              {usd(summary.bandMinUsd)}–{usd(summary.bandMaxUsd)}
            </div>
          </div>
          <div className="fact">
            <div className="k">
              Mark now
              <Label kind={mode} />
            </div>
            <div className="v">{usd(summary.markUsd)}</div>
          </div>
          <div className="fact">
            <div className="k">
              Max leverage
              <Label kind={mode} />
            </div>
            <div className="v">{summary.maxLeverage.toString()}x</div>
          </div>
        </div>
      )}
    </section>
  );
}
