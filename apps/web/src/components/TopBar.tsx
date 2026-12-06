import { LATEST_RECORDING, RECORDINGS, type DataMode } from "../data/source.js";

// The offline recording's day in US Eastern time, e.g. "6 Dec".
const RECORDED_DAY = new Date(RECORDINGS[LATEST_RECORDING]).toLocaleDateString("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "America/New_York",
});

export type Theme = "day" | "night";

interface Props {
  readonly mode: DataMode;
  readonly onMode: (mode: DataMode) => void;
  readonly theme: Theme;
  readonly onTheme: (theme: Theme) => void;
  readonly retrievedAt: string | null;
}

/** A ring with a tick on a horizon: a pre-flight check. */
function BrandMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="12.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3 16.5h22" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.35" />
      <path
        d="M8.5 13.5l3.8 3.8 7.4-8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TopBar({ mode, onMode, theme, onTheme, retrievedAt }: Props) {
  const time = retrievedAt
    ? new Date(retrievedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;
  return (
    <header className="topbar">
      <a className="brand" href="./" aria-label="Preflyt home">
        <BrandMark />
        <span className="brand-name">Preflyt</span>
        <span className="brand-tag">Off-hours risk for Phoenix stock perps</span>
      </a>
      <div className="topbar-actions">
        <span className="small muted" aria-live="polite">
          <span
            className={`live-dot${mode === "RECORDED" ? " recorded" : ""}`}
            aria-hidden="true"
          />
          {mode === "LIVE" ? `Live${time ? ` · ${time}` : ""}` : `Recorded ${RECORDED_DAY}`}
        </span>
        <div className="seg" role="group" aria-label="Data source">
          <button
            type="button"
            aria-pressed={mode === "LIVE"}
            onClick={() => onMode("LIVE")}
            title="Phoenix's public API, now"
          >
            Live
          </button>
          <button
            type="button"
            aria-pressed={mode === "RECORDED"}
            onClick={() => onMode("RECORDED")}
            title={`Saved Phoenix data from ${RECORDED_DAY} 2026; works offline`}
          >
            Recorded
          </button>
        </div>
        <button
          className="btn small"
          type="button"
          onClick={() => onTheme(theme === "day" ? "night" : "day")}
          aria-label={`Switch to ${theme === "day" ? "night" : "day"} theme`}
        >
          {theme === "day" ? "Night" : "Day"}
        </button>
      </div>
    </header>
  );
}
