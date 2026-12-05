// Kalshi public market data (no key): the reference price for World markets that mirror a
// Kalshi contract (D5), and the close time World does not put on chain (D6).
import { venues } from "@app/config/constants";
import { z } from "zod";
import { type Fetched, getJson } from "./http";

const dollars = z.union([z.string(), z.number()]).transform((v) => Number(v));

export const kalshiMarketSchema = z.object({
  ticker: z.string(),
  event_ticker: z.string(),
  status: z.string(),
  yes_sub_title: z.string().optional().default(""),
  floor_strike: z.number().nullable().optional(),
  close_time: z.string(),
  expected_expiration_time: z.string().nullable().optional(),
  yes_bid_dollars: dollars,
  yes_ask_dollars: dollars,
  last_price_dollars: dollars.optional(),
});
export type KalshiMarket = z.infer<typeof kalshiMarketSchema>;

export const kalshiEventSchema = z.object({
  event_ticker: z.string(),
  series_ticker: z.string().optional(),
  title: z.string(),
  sub_title: z.string().optional().default(""),
  markets: z.array(kalshiMarketSchema).optional().default([]),
});
export type KalshiEvent = z.infer<typeof kalshiEventSchema>;

/** Mid in bps when the book has both sides and is no wider than `maxSpreadBps`. */
export function kalshiMid(m: Pick<KalshiMarket, "yes_bid_dollars" | "yes_ask_dollars">): number | null {
  const bid = Math.round(m.yes_bid_dollars * 10_000);
  const ask = Math.round(m.yes_ask_dollars * 10_000);
  if (bid <= 0 || ask >= 10_000 || ask <= bid || ask - bid > venues.kalshiMaxSpreadBps) return null;
  return Math.round((bid + ask) / 2);
}

/** When the game is expected to end; Kalshi's close_time is the late settlement bound. */
export function expectedEndMs(m: KalshiMarket): number {
  return Date.parse(m.expected_expiration_time ?? m.close_time);
}

export async function listKalshiEvents(series: string): Promise<KalshiEvent[]> {
  const out: KalshiEvent[] = [];
  let cursor = "";
  for (let page = 0; page < 10; page++) {
    const url = `${venues.kalshiApi}/events?series_ticker=${series}&status=open&with_nested_markets=true&limit=200${cursor ? `&cursor=${cursor}` : ""}`;
    const { json } = await getJson<{ events?: unknown[]; cursor?: string }>(url);
    out.push(...z.array(kalshiEventSchema).parse(json.events ?? []));
    cursor = json.cursor ?? "";
    if (!cursor) break;
  }
  return out;
}

export type KalshiQuote = { market: KalshiMarket; midBps: number | null; fetched: Fetched<unknown> };

export async function readKalshiQuote(ticker: string): Promise<KalshiQuote> {
  const fetched = await getJson<{ market: unknown }>(
    `${venues.kalshiApi}/markets/${encodeURIComponent(ticker)}`,
  );
  const market = kalshiMarketSchema.parse(fetched.json.market);
  return { market, midBps: kalshiMid(market), fetched };
}
