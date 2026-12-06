import { useEffect, useState } from "react";
import type { AccountsAt, ExchangeSnapshot } from "@preflyt/adapters";
import type { MarketSnapshot } from "../data/source.js";
import { SOLANA_HOST, loadExchangeAccounts, readAccountOwners } from "../data/verify.js";
import { Label } from "./Label.js";
import { StatusMark } from "./Verdict.js";

interface Props {
  readonly snapshot: MarketSnapshot;
  readonly symbol: string;
}

interface Row {
  readonly name: string;
  readonly key: string;
  /** What Solana should say for the account to be the one Phoenix names. */
  readonly expect: "program" | "owned";
}

const EXPLORER = "https://explorer.solana.com/address/";
const REPO = "https://github.com/Krit-Jain/Preflyt";

function short(key: string): string {
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

function ownerCheck(row: Row, programId: string, at: AccountsAt | null, i: number) {
  if (!at) return <span className="muted">not asked yet</span>;
  const meta = at.accounts[i];
  if (!meta)
    return (
      <>
        <StatusMark status="fail" /> no such account
      </>
    );
  const ok = row.expect === "program" ? meta.executable : meta.owner === programId;
  const word =
    row.expect === "program"
      ? meta.executable
        ? "a deployed program"
        : "not a program"
      : ok
        ? "owned by Phoenix's program"
        : `owned by ${short(meta.owner)}`;
  return (
    <>
      <StatusMark status={ok ? "pass" : "fail"} /> {word}
    </>
  );
}

/** What Solana makes checkable, asked of Solana itself, and what Preflyt does off-chain. */
export function VerifyView({ snapshot, symbol }: Props) {
  const [exchange, setExchange] = useState<ExchangeSnapshot | "error" | null>(null);
  const [answer, setAnswer] = useState<AccountsAt | "asking" | "error" | null>(null);

  useEffect(() => {
    let current = true;
    loadExchangeAccounts(snapshot.mode).then(
      (e) => current && setExchange(e),
      () => current && setExchange("error"),
    );
    return () => {
      current = false;
    };
  }, [snapshot.mode]);

  if (exchange === null) return <div className="card">Reading Phoenix&apos;s account list…</div>;
  if (exchange === "error")
    return <div className="card">Phoenix&apos;s API did not answer; try the recorded mode.</div>;

  const { programId, globalTraderIndex } = exchange.exchange;
  const market = snapshot.markets.find((m) => m.symbol === symbol) ?? snapshot.markets[0];
  const rows: Row[] = [
    { name: "Phoenix's program", key: programId, expect: "program" },
    ...globalTraderIndex.map((key) => ({
      name: "Trader index: lists every active trader account",
      key,
      expect: "owned" as const,
    })),
    ...(market?.marketPubkey
      ? [
          {
            name: `${market.symbol} market account`,
            key: market.marketPubkey,
            expect: "owned" as const,
          },
        ]
      : []),
  ];
  const at = answer !== null && typeof answer === "object" ? answer : null;

  async function ask() {
    setAnswer("asking");
    try {
      setAnswer(await readAccountOwners(rows.map((r) => r.key)));
    } catch {
      setAnswer("error");
    }
  }

  return (
    <>
      <section className="card">
        <p className="eyebrow">
          <b>01</b> Ask Solana directly <Label kind="LIVE" />
        </p>
        <p className="lede" style={{ marginTop: 0 }}>
          These are the accounts Phoenix&apos;s API names. Your browser asks a public Solana node,{" "}
          {SOLANA_HOST}, not Phoenix, whether each one really belongs to Phoenix&apos;s program. Any
          Solana node or explorer gives the same answer.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th>Address</th>
                <th>What Solana says</th>
                <th className="r">Size</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.key}>
                  <td>{row.name}</td>
                  <td className="num">
                    <a href={`${EXPLORER}${row.key}`} rel="noreferrer" title={row.key}>
                      {short(row.key)}
                    </a>
                  </td>
                  <td>{ownerCheck(row, programId, at, i)}</td>
                  <td className="r num">
                    {at?.accounts[i]
                      ? `${(at.accounts[i]?.space ?? 0).toLocaleString("en-US")} B`
                      : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="books-bar">
          <button
            className="btn"
            type="button"
            onClick={() => void ask()}
            disabled={answer === "asking"}
          >
            {answer === "asking" ? "Asking Solana…" : "Ask Solana now"}
          </button>
          {at && (
            <span className="small muted" style={{ marginLeft: 12 }}>
              Answered by {SOLANA_HOST} at slot {at.slot.toLocaleString("en-US")}.
            </span>
          )}
          {answer === "error" && (
            <span className="small" style={{ marginLeft: 12 }}>
              The Solana node did not answer; it limits public requests, so try again shortly.
            </span>
          )}
        </div>
      </section>

      <section className="card">
        <p className="eyebrow">
          <b>02</b> Why this needs Solana
        </p>
        <p style={{ marginTop: 0 }}>
          On a centralised exchange, other traders&apos; positions are private. Nobody outside could
          count how much is exposed at a reopen, or test a margin model against real accounts. On
          Phoenix, every trader account is a public Solana account, listed in the on-chain index
          above. That is how the <em>Across Phoenix</em> card counts every active trader&apos;s
          stock perps, and how Preflyt checked its margin model against Phoenix&apos;s own figures
          on those accounts. Anyone can repeat both.
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          Preflyt itself is off-chain on purpose. It only reads: no smart contract, no wallet
          connection, no signing. A risk check has nothing to write.
        </p>
      </section>

      <section className="card">
        <p className="eyebrow">
          <b>03</b> Where each number comes from
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Input</th>
                <th>Read from</th>
                <th>Checked on Solana?</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Which traders exist</td>
                <td>Phoenix&apos;s trader index account</td>
                <td>Yes: decoded from chain state</td>
              </tr>
              <tr>
                <td>Each trader&apos;s positions and margin</td>
                <td>Phoenix&apos;s API, for the traders found on-chain</td>
                <td>The accounts are on Solana; the figures are Phoenix&apos;s</td>
              </tr>
              <tr>
                <td>Market rules: leverage, margin factors, bounds, calendar</td>
                <td>Phoenix&apos;s API</td>
                <td>
                  Not decoded from chain. Bounds and calendar are checked against the docs and NYSE;
                  margin factors against Phoenix&apos;s own figures on real accounts
                </td>
              </tr>
              <tr>
                <td>Price history and order books</td>
                <td>Phoenix&apos;s API</td>
                <td>No</td>
              </tr>
              <tr>
                <td>Every calculation</td>
                <td>Your browser, from open-source code</td>
                <td>Off-chain by design</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <p className="eyebrow">
          <b>04</b> Reproduce every number
        </p>
        <p style={{ marginTop: 0 }}>
          From a copy of the <a href={REPO}>repository</a>, with Node 20 and pnpm:
        </p>
        <pre className="small">
          {[
            "pnpm install && pnpm test        # every rule and model, tested by hand",
            "pnpm scan:exchange               # every active trader, totals only",
            "pnpm build:closures && pnpm study:closures   # Phoenix's closure history",
            "pnpm record:books --until <time> # then pnpm study:impact",
          ].join("\n")}
        </pre>
      </section>
    </>
  );
}
