import { useState } from "react";
import type { ShareableReport } from "@preflyt/engine";
import { shareFragment } from "../model/share.js";

/** Puts the check in the link's #fragment: it is never sent to any server. */
export function ShareButton({ report }: { report: ShareableReport }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = `${location.origin}${location.pathname}#${shareFragment(report)}`;
    history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <button className="button secondary" type="button" onClick={() => void share()}>
        Copy link to this check
      </button>
      <span className="small muted" aria-live="polite">
        {copied
          ? "Link copied. It holds this position and the market data it used."
          : "The link holds the position; nothing is uploaded."}
      </span>
    </div>
  );
}
