// The reference price for one room right now (D5): Kalshi twin mid, or the Up fair value.
import { venues } from "@app/config/constants";
import { type Fetched, readKalshiQuote, readSpot, readWindowOpen, upFairBps } from "@app/venues";
import type { RoomSource } from "./registry";

export type Quote = { mBps: number; label: string; reads: Fetched<unknown>[]; openPrice?: number };

/** Program range for m (Config m_min..m_max). */
export const clampM = (bps: number) => Math.min(9_999, Math.max(1, Math.round(bps)));

export async function quote(source: RoomSource, nowS: number): Promise<Quote | null> {
  if (source.type === "kalshi") {
    const q = await readKalshiQuote(source.ticker);
    // A one-sided or wide book is no price: skip the tick and let the room go stale.
    if (q.midBps === null) return null;
    return { mBps: clampM(q.midBps), label: `kalshi:${source.ticker}`, reads: [q.fetched] };
  }
  if (nowS < source.windowStartS) {
    return { mBps: 5_000, label: `spot:${source.asset}:before-window`, reads: [] };
  }
  const reads: Fetched<unknown>[] = [];
  let open = source.openPrice;
  if (open === undefined) {
    const o = await readWindowOpen(source.asset, source.windowStartS);
    reads.push(o.fetched);
    open = o.price;
  }
  const spot = await readSpot(source.asset);
  reads.push(spot.fetched);
  const left = source.windowEndS - nowS;
  const mBps = clampM(upFairBps(spot.price, open, left, venues.upVolAnnual[source.asset]));
  return { mBps, label: `spot:${source.asset}`, reads, openPrice: open };
}
