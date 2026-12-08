import { useEffect, useState } from "react";
import {
  toSessionCalendar,
  type AccountPosition,
  type VenueAccount,
  type VenuePosition,
} from "@preflyt/adapters";
import { Dec } from "@preflyt/engine";
import { calendarIdOf, type MarketSnapshot } from "../data/source.js";
import { stopReach } from "../model/account.js";
import { buildCheck, type CheckInput, type PositionDraft } from "../model/check.js";
import {
  DEFAULT_ORDER,
  isLadder,
  ladderFor,
  partialFills,
  positionDraftFor,
  twapWindow,
  type OrderDraft,
} from "../model/order.js";
import holidays from "../../../../fixtures/reference/nyse-holidays.json";
import { buildChecklist } from "../model/checklist.js";
import { checkHolidays } from "../model/rules.js";
import { historyFor } from "../model/history.js";
import { marketSummary } from "../model/market.js";
import { plain, reportFor } from "../model/share.js";
import { upcomingClosures } from "../model/timeline.js";
import { DEFAULT_DRAFT } from "../start.js";
import { AccountPanel } from "./AccountPanel.js";
import { History } from "./History.js";
import { MarketPicker } from "./MarketPicker.js";
import { OrderLadder } from "./OrderLadder.js";
import { PositionForm } from "./PositionForm.js";
import { PriceExplorer } from "./PriceExplorer.js";
import { SessionClock } from "./SessionClock.js";
import { ShareButton } from "./ShareButton.js";
import { Timeline } from "./Timeline.js";
import { useClosureDataset } from "./useClosureDataset.js";
import { PricePull } from "./PricePull.js";
import { useOrderbook, type BookState } from "./useOrderbook.js";
import { Verdict } from "./Verdict.js";
import { WalletLookup } from "./WalletLookup.js";

interface Props {
  readonly snapshot: MarketSnapshot;
  readonly at: Date;
  readonly symbol: string;
  readonly onSymbol: (symbol: string) => void;
  /** A position opened from a shared link, if any. */
  readonly sharedInput: CheckInput | null;
}

/** One position, or one wallet's accounts, checked against the next closure. */
export function CheckView({ snapshot, at, symbol, onSymbol: setSymbol, sharedInput }: Props) {
  const [tab, setTab] = useState<"manual" | "wallet">(sharedInput?.kind ?? "manual");
  const [draft, setDraft] = useState<PositionDraft>(
    sharedInput?.kind === "manual" ? sharedInput.draft : DEFAULT_DRAFT,
  );
  const [order, setOrder] = useState<OrderDraft>(DEFAULT_ORDER);
  const [walletPosition, setWalletPosition] = useState<VenuePosition | AccountPosition | null>(
    sharedInput?.kind === "wallet" ? sharedInput.position : null,
  );
  const [account, setAccount] = useState<{
    readonly values: readonly VenueAccount[];
    readonly synthetic: boolean;
  } | null>(null);

  const summary = marketSummary(snapshot, symbol, at);
  const dataset = useClosureDataset(symbol);
  // The book sets Phoenix's price only while closed; offline, the recording's books are used.
  const closed = summary?.regime.regime === "CLOSED";
  const recordedBook = snapshot.books?.get(symbol);
  const liveBook = useOrderbook(symbol, closed && snapshot.mode === "LIVE");
  const book: BookState =
    snapshot.mode === "LIVE"
      ? liveBook
      : recordedBook
        ? { status: "ready", book: recordedBook, at: new Date(snapshot.retrievedAt) }
        : { status: "off" };
  const showPull = closed && book.status !== "off";
  const oracle = snapshot.stats.get(symbol)?.oracle_price;

  useEffect(() => {
    if (summary && draft.entryPriceUsd === "")
      setDraft((d) => ({ ...d, entryPriceUsd: plain(summary.referenceUsd, 2) }));
  }, [summary, draft.entryPriceUsd]);

  const view = snapshot.markets.find((m) => m.symbol === symbol);
  const rawCalendar = view && snapshot.calendars.get(calendarIdOf(view));
  const calendar = rawCalendar ? toSessionCalendar(rawCalendar) : null;
  const scale = tab === "manual" && order.kind === "scale" && view ? ladderFor(order, view) : null;
  const ladder = scale && isLadder(scale) ? scale : null;
  const orderErrors = scale && !isLadder(scale) ? scale : {};
  const twap =
    order.kind === "twap" && calendar ? twapWindow(calendar, at, order.twapMinutes) : null;
  const leverageDec = /^\d+(\.\d+)?$/.test(draft.leverage.trim())
    ? new Dec(draft.leverage.trim())
    : null;
  const fills =
    ladder && view && leverageDec?.gt(0)
      ? partialFills(ladder, draft.side, leverageDec, view)
      : null;

  /** Switching to a scale order starts from a ladder below (long) or above (short) the last price. */
  const changeOrder = (patch: Partial<OrderDraft>) =>
    setOrder((o) => {
      const next = { ...o, ...patch };
      if (patch.kind === "scale" && next.lowerUsd === "" && summary) {
        const ref = summary.referenceUsd;
        const [low, high] = draft.side === "long" ? ["0.9", "0.99"] : ["1.01", "1.1"];
        const value = /^\d+(\.\d+)?$/.test(draft.positionUsd)
          ? new Dec(draft.positionUsd)
          : new Dec(1000);
        return {
          ...next,
          lowerUsd: plain(ref.times(low), 2),
          upperUsd: plain(ref.times(high), 2),
          sizeBase: plain(value.div(ref), 3),
        };
      }
      return next;
    });

  const input =
    tab === "wallet"
      ? walletPosition && walletPosition.symbol === symbol
        ? ({
            kind: "wallet",
            position: walletPosition,
            synthetic: account?.synthetic ?? false,
          } as const)
        : null
      : order.kind === "scale" && !ladder
        ? null
        : ({ kind: "manual", draft: positionDraftFor(draft, ladder) } as const);
  const outcome = input ? buildCheck(snapshot, symbol, input, at) : null;
  const result = outcome?.ok ? outcome.result : null;

  const distance = result?.verdict.closure.adverseDistanceFraction ?? null;
  const history =
    result &&
    distance &&
    distance.gt(0) &&
    dataset &&
    dataset !== "loading" &&
    dataset.closures.length > 0
      ? historyFor(dataset, result.position.side, distance)
      : null;
  const closure = calendar ? upcomingClosures(calendar, at, 7)[0] : undefined;
  const stopUsd =
    tab === "wallet" && walletPosition && "stopLossPriceUsd" in walletPosition
      ? walletPosition.stopLossPriceUsd
      : null;
  const stop =
    result && summary && stopUsd
      ? {
          priceUsd: new Dec(stopUsd),
          reach: stopReach(result.position.side, new Dec(stopUsd), summary),
        }
      : null;
  const items =
    result && closure
      ? buildChecklist({ result, history: history?.count ?? null, closure, at, stop })
      : [];

  return (
    <>
      {summary && calendar && (
        <SessionClock calendar={calendar} summary={summary} at={at} mode={snapshot.mode} />
      )}
      <div className="workspace" style={{ marginTop: 20 }}>
        <aside>
          <MarketPicker
            markets={snapshot.markets}
            symbol={symbol}
            onSymbol={(s) => {
              setSymbol(s);
              setDraft((d) => ({ ...d, entryPriceUsd: "" }));
            }}
            summary={summary}
            mode={snapshot.mode}
          />
          <section className="card" aria-labelledby="position-title">
            <p className="eyebrow" id="position-title">
              <b>02</b> Position
            </p>
            <div
              className="seg block"
              role="group"
              aria-label="How to enter a position"
              style={{ marginBottom: 16 }}
            >
              <button
                type="button"
                aria-pressed={tab === "manual"}
                onClick={() => setTab("manual")}
              >
                Enter one
              </button>
              <button
                type="button"
                aria-pressed={tab === "wallet"}
                onClick={() => setTab("wallet")}
              >
                From a wallet
              </button>
            </div>
            {tab === "manual" ? (
              <PositionForm
                draft={draft}
                onDraft={setDraft}
                errors={outcome && !outcome.ok ? outcome.errors : {}}
                summary={summary}
                symbol={symbol}
                order={order}
                onOrder={changeOrder}
                orderErrors={orderErrors}
                twap={twap}
              />
            ) : (
              <WalletLookup
                mode={snapshot.mode}
                markets={snapshot.markets}
                onAccounts={(found, synthetic) => {
                  setAccount(found.length > 0 ? { values: found, synthetic } : null);
                  const first = found[0]?.positions[0];
                  if (first) {
                    setWalletPosition(first);
                    setSymbol(first.symbol);
                  }
                }}
              />
            )}
            {result && !(tab === "wallet" && account?.synthetic) && (
              <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--rule)" }}>
                <ShareButton
                  report={reportFor(symbol, result, snapshot.mode, snapshot.retrievedAt)}
                />
              </div>
            )}
          </section>
        </aside>

        <main>
          {tab === "wallet" &&
            account?.values.map((a) => (
              <AccountPanel
                key={a.subaccountIndex}
                account={a}
                source={account.synthetic ? "SYNTHETIC" : "LIVE"}
                snapshot={snapshot}
                at={at}
                selected={
                  walletPosition && "stopLossPriceUsd" in walletPosition ? walletPosition : null
                }
                onPick={(p) => {
                  setWalletPosition(p);
                  setSymbol(p.symbol);
                }}
              />
            ))}
          {result ? (
            <Verdict result={result} items={items} />
          ) : (
            <section className="card">
              <p className="eyebrow">
                <b>03</b> Pre-flight check
              </p>
              <p className="muted" style={{ margin: 0 }}>
                {outcome && !outcome.ok && outcome.errors.market
                  ? outcome.errors.market
                  : tab === "wallet"
                    ? "Look up a wallet to check its stock perp positions."
                    : "Enter a position to run the check."}
              </p>
            </section>
          )}
          {tab === "manual" && ladder && (
            <OrderLadder ladder={ladder} fills={fills} side={draft.side} symbol={symbol} />
          )}
          {result && summary && <PriceExplorer result={result} summary={summary} />}
          {summary && (
            <History
              summary={summary}
              side={result?.position.side ?? draft.side}
              dataset={dataset}
              view={history}
              currentLeverage={tab === "manual" ? Number(draft.leverage) : null}
              onUseLeverage={
                tab === "manual"
                  ? (l) => setDraft((d) => ({ ...d, leverage: String(l) }))
                  : undefined
              }
            />
          )}
          {/* A fixed-book scenario, so it follows the rules and the history it is weaker than. */}
          {showPull && summary && oracle !== undefined && (
            <PricePull
              source={snapshot.mode}
              summary={summary}
              oracleUsd={new Dec(oracle)}
              book={book}
              position={
                result
                  ? {
                      side: result.position.side,
                      liquidationUsd: result.verdict.liquidationPriceUsd,
                    }
                  : null
              }
            />
          )}
          {calendar && rawCalendar && (
            <Timeline
              calendar={calendar}
              now={at}
              mode={snapshot.mode}
              unlisted={checkHolidays(rawCalendar.document, holidays, at, 35).filter(
                (h) => h.status !== "listed",
              )}
            />
          )}
        </main>
      </div>
    </>
  );
}
