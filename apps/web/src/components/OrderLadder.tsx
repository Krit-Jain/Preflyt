import type { Side } from "@preflyt/engine";
import { usd } from "../model/format.js";
import type { Ladder, PartialFill } from "../model/order.js";
import { plain } from "../model/share.js";
import { Label } from "./Label.js";

/** A scale order's ladder, and the liquidation price after each step of it fills. */
export function OrderLadder({
  ladder,
  fills,
  side,
  symbol,
}: {
  ladder: Ladder;
  fills: readonly PartialFill[] | null;
  side: Side;
  symbol: string;
}) {
  return (
    <section className="card" aria-labelledby="ladder-title">
      <p className="eyebrow" id="ladder-title">
        Scale order
      </p>
      <h2 style={{ margin: "0 0 6px" }}>
        {ladder.levels.length} {side === "long" ? "bids" : "asks"} averaging{" "}
        {usd(ladder.averageUsd)} <Label kind="MODELLED" />
      </h2>
      <p className="muted" style={{ margin: "0 0 14px" }}>
        The ladder Phoenix&apos;s order form places for these settings, computed with the same rule
        as Phoenix&apos;s own code.{" "}
        {side === "long" ? "Bids fill from the highest down" : "Asks fill from the lowest up"} as
        the price moves through them. Until an order fills it still adds margin, so the liquidation
        price after a partial fill uses Phoenix&apos;s order-aware rule.
        {ladder.reducedForSize
          ? " The size is too small for every order to get one lot, so there are fewer orders."
          : ""}
        {ladder.mergedLevels ? " Some orders landed on the same price and were merged." : ""}
      </p>
      <table>
        <thead>
          <tr>
            <th>After</th>
            <th className="r">Filled at</th>
            <th className="r">Position</th>
            <th className="r">Average entry</th>
            <th className="r">
              Liquidation <Label kind="MODELLED" />
            </th>
          </tr>
        </thead>
        <tbody>
          {fills
            ? fills.map((f) => (
                <tr key={f.filled}>
                  <td>
                    {f.filled} of {fills.length}
                  </td>
                  <td className="r num">{usd(f.filledAtUsd)}</td>
                  <td className="r num">
                    {plain(f.sizeBase, 6)} {symbol}
                  </td>
                  <td className="r num">{usd(f.averageUsd)}</td>
                  <td className="r num">{f.liquidationUsd ? usd(f.liquidationUsd) : "none"}</td>
                </tr>
              ))
            : ladder.levels.map((l) => (
                <tr key={l.priceUsd.toString()}>
                  <td>Order</td>
                  <td className="r num">{usd(l.priceUsd)}</td>
                  <td className="r num">
                    {plain(l.sizeBase, 6)} {symbol}
                  </td>
                  <td className="r">–</td>
                  <td className="r">–</td>
                </tr>
              ))}
        </tbody>
      </table>
      {!fills && (
        <p className="small muted" style={{ margin: "10px 0 0" }}>
          Phoenix&apos;s data for this market has no order risk factor, so partial fills are not
          checked.
        </p>
      )}
    </section>
  );
}
