import { ReportFormatError, type ShareableReport } from "@preflyt/engine";
import type { Theme } from "./components/TopBar.js";
import type { PositionDraft } from "./model/check.js";
import { decodeReport } from "./model/share.js";

export type Shared = { report: ShareableReport } | { error: string } | null;

export function readShared(): Shared {
  if (location.hash.length < 2) return null;
  try {
    return { report: decodeReport(location.hash) };
  } catch (error) {
    return { error: error instanceof ReportFormatError ? error.message : "unreadable link" };
  }
}

export function initialTheme(): Theme {
  const asked = new URLSearchParams(location.search).get("theme");
  if (asked === "day" || asked === "night") return asked;
  const saved = localStorage.getItem("preflyt-theme");
  if (saved === "day" || saved === "night") return saved;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day";
}

export const DEFAULT_DRAFT: PositionDraft = {
  side: "long",
  entryPriceUsd: "",
  positionUsd: "1000",
  leverage: "10",
};

export type View = "check" | "markets" | "rules" | "verify";

/** `?view=markets`, `rules` or `verify` opens that view directly, e.g. from a shared link. */
export function initialView(): View {
  const asked = new URLSearchParams(location.search).get("view");
  return asked === "markets" || asked === "rules" || asked === "verify" ? asked : "check";
}
