import type { DataMode } from "../data/source.js";

const MODES: { value: DataMode; label: string; hint: string }[] = [
  { value: "LIVE", label: "Live", hint: "Phoenix's public API, now" },
  {
    value: "RECORDED",
    label: "Recorded",
    hint: "Saved Phoenix data from 5 Dec 2026; works offline",
  },
];

export function Header({ mode, onMode }: { mode: DataMode; onMode: (mode: DataMode) => void }) {
  return (
    <header>
      <div className="header">
        <div className="brand">
          <h1>Preflyt</h1>
          <span className="muted small">Off-hours risk check for stock perps on Phoenix</span>
        </div>
        <div className="mode-switch" role="group" aria-label="Data source">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              title={m.hint}
              aria-pressed={mode === m.value}
              onClick={() => onMode(m.value)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <p className="tagline">
        Before you hold a stock perp through the weekend, overnight or a holiday, see when and how
        it can be liquidated.
      </p>
    </header>
  );
}
