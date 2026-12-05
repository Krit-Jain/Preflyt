# Unverified

Anything Preflyt relies on that has not been confirmed from package types, a real response, or docs
that have been read and checked. Items leave this list only with evidence, recorded in
`verification-results.md`.

| #   | Item                                                                                                              | Why it matters                                   | How to verify                                                                  | Status |
| --- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------ | ------ |
| U1  | Shape of `commodityMetadata` while a market is **open**: is `markPriceBand` absent or null, and what is `status`? | The schema keeps band fields optional until seen | Record a market during US hours on Mon 7 Dec (the recorder captures it)        | Open   |
| U2  | `isReopen` semantics: when is it `true`, and for how long after 20:00 ET Sunday?                                  | The "last weekend" panel labels the snap window  | Recorder output around 2026-12-07T01:00Z                                       | Open   |
| U3  | Trader-state `liquidationPrice` on a real funded account                                                          | Address mode shows it as `LIVE`                  | The maintainer's own address, or skip address mode                             | Open   |
| U4  | Whether cross-margin liquidation prices for equity perps include impact-priced mark during closure                | Address-mode verdict                             | Compare the recorded weekend mark band with a live position, if one exists     | Open   |
| U5  | Market context figures (Pyth Nov 2026 volume, NVDA reinstatement move, Drift exploit, NVDA OI)                    | They may appear in the README and the demo       | A primary source for each, or the figure is removed                            | Open   |
| U6  | Licensing of a multi-year daily stock OHLC source (V5)                                                            | The longer gap history depends on it             | Choose a source whose terms allow publishing derived counts                    | Open   |
| U7  | Whether today's `us_equities_extended` calendar matches the one Phoenix applied at each past closure              | Past closures are located with today's calendar  | Compare measured index flat periods with each period; any mismatch is excluded | Open   |
