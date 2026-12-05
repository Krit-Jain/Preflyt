export type Provenance = "LIVE" | "RECORDED" | "MODELLED" | "HISTORICAL" | "SYNTHETIC";

const MEANING: Record<Provenance, string> = {
  LIVE: "Fetched from Phoenix's public API just now.",
  RECORDED: "From a saved Phoenix response; the time is shown at the top of the page.",
  MODELLED: "Calculated by Preflyt from Phoenix's documented margin rules.",
  HISTORICAL: "Counted over Phoenix's own past price history.",
  SYNTHETIC: "Invented example data, not real.",
};

/** Every number on screen carries one of these, so its source is never ambiguous. */
export function Label({ kind }: { kind: Provenance }) {
  return (
    <span
      className={`label ${kind}`}
      title={MEANING[kind]}
      aria-label={`${kind}: ${MEANING[kind]}`}
    >
      {kind}
    </span>
  );
}
