// Read-only inputs for the house agents (T08). Never shown as venue cards.
import { venues } from "@app/config/constants";
import { type Connection, PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { getJson, HttpError } from "./http";

const gdeltSchema = z.object({
  articles: z
    .array(
      z.object({ url: z.string(), title: z.string(), seendate: z.string(), domain: z.string().optional() }),
    )
    .optional()
    .default([]),
});
export type NewsItem = { url: string; title: string; seenAt: number; domain: string };

/** GDELT seendate "20261205T113000Z" → ms. */
export function gdeltTime(s: string): number {
  const m = s.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (!m) return Number.NaN;
  const [y, mo, d, h, mi, se] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  return Date.UTC(y, mo - 1, d, h, mi, se);
}

// GDELT answers 429 to more than one request per 5 s; the same query within 5 min is served
// from memory.
const GDELT_GAP_MS = 6_000;
const GDELT_CACHE_MS = 300_000;
let gdeltNext = 0;
const gdeltCache = new Map<string, { at: number; items: NewsItem[] }>();

/** News index NewsHound reads, from NEWS_SOURCE. "none" (the default) means no news at all. */
export type NewsSource = "none" | "gdelt" | "coingecko";
export function newsSource(): NewsSource {
  const s = process.env.NEWS_SOURCE;
  return s === "gdelt" || s === "coingecko" ? s : "none";
}

/**
 * Recent English news, newest first; empty when no news source is set. `query` is the GDELT
 * search text; `asset` (BTC, ETH, ...) is what CoinGecko filters on, so a game room (no asset)
 * gets no CoinGecko news.
 */
export async function readNews(
  query: string,
  asset: string | null,
  max = 20,
  timespan = "24h",
): Promise<NewsItem[]> {
  const source = newsSource();
  if (source === "gdelt") return readGdelt(query, max, timespan);
  if (source === "coingecko") return asset ? readCoingecko(asset, max) : [];
  return [];
}

const coingeckoSchema = z.array(
  z.object({
    title: z.string(),
    url: z.string(),
    posted_at: z.string(),
    type: z.string().optional(),
    source_name: z.string().optional().default(""),
  }),
);

/** CoinGecko /news rows → headlines; guides and undated rows are dropped. */
export function coingeckoItems(json: unknown): NewsItem[] {
  return coingeckoSchema
    .parse(json)
    .filter((a) => (a.type ?? "news") === "news")
    .map((a) => ({
      url: a.url,
      title: a.title,
      seenAt: Date.parse(a.posted_at),
      domain: a.source_name || new URL(a.url).hostname,
    }))
    .filter((a) => Number.isFinite(a.seenAt));
}

// Every room on the same coin asks the same question: one request per coin per 5 min.
const COINGECKO_CACHE_MS = 300_000;
const coingeckoCache = new Map<string, { at: number; items: NewsItem[] }>();

async function readCoingecko(asset: string, max: number): Promise<NewsItem[]> {
  const id = (venues.coingeckoIds as Record<string, string>)[asset];
  if (!id) return [];
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("NEWS_SOURCE=coingecko needs COINGECKO_API_KEY");
  const url = `${venues.coingeckoProApi}/news?coin_id=${id}&per_page=${Math.min(max, 20)}`;
  const hit = coingeckoCache.get(url);
  if (hit && Date.now() - hit.at < COINGECKO_CACHE_MS) return hit.items;
  const { json } = await getJson(url, { "x-cg-pro-api-key": key });
  const items = coingeckoItems(json);
  coingeckoCache.set(url, { at: Date.now(), items });
  return items;
}

async function readGdelt(query: string, max: number, timespan: string): Promise<NewsItem[]> {
  const q = encodeURIComponent(`${query} sourcelang:english`);
  const url = `${venues.gdeltApi}?query=${q}&mode=artlist&format=json&sort=datedesc&maxrecords=${max}&timespan=${timespan}`;
  const hit = gdeltCache.get(url);
  if (hit && Date.now() - hit.at < GDELT_CACHE_MS) return hit.items;
  const wait = gdeltNext - Date.now();
  gdeltNext = Math.max(Date.now(), gdeltNext) + GDELT_GAP_MS;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const { json } = await getJson(url).catch((e: unknown) => {
    // A 429 means "slow down": hold every GDELT request for a minute.
    if (e instanceof HttpError && e.status === 429) gdeltNext = Date.now() + 60_000;
    throw e;
  });
  const items = gdeltSchema.parse(json).articles.map((a) => ({
    url: a.url,
    title: a.title,
    seenAt: gdeltTime(a.seendate),
    domain: a.domain ?? new URL(a.url).hostname,
  }));
  gdeltCache.set(url, { at: Date.now(), items });
  return items;
}

const polyMarketSchema = z.object({
  question: z.string(),
  slug: z.string().optional().default(""),
  outcomePrices: z.string().optional(),
  bestBid: z.number().nullish(),
  bestAsk: z.number().nullish(),
  closed: z.boolean().optional(),
});
const polySearchSchema = z.object({
  events: z
    .array(
      z.object({
        title: z.string(),
        startTime: z.string().nullish(),
        endDate: z.string().nullish(),
        markets: z.array(polyMarketSchema).optional().default([]),
      }),
    )
    .optional()
    .default([]),
});
/** One open Polymarket market; `startMs` is its event's start (game time), when it has one. */
export type PolyMarket = {
  question: string;
  slug: string;
  event: string;
  startMs: number;
  yesBps: number | null;
};

/** Open Polymarket markets in active events matching `text`, with the first outcome's price in bps. */
export async function searchPolymarket(text: string, limit = 10): Promise<PolyMarket[]> {
  const url = `${venues.polymarketGammaApi}/public-search?q=${encodeURIComponent(text)}&limit_per_type=${limit}&events_status=active`;
  const { json } = await getJson(url);
  return polySearchSchema.parse(json).events.flatMap((e) =>
    e.markets
      .filter((m) => !m.closed)
      .map((m) => {
        const prices = m.outcomePrices ? (JSON.parse(m.outcomePrices) as string[]) : [];
        const mid = m.bestBid != null && m.bestAsk != null ? (m.bestBid + m.bestAsk) / 2 : Number(prices[0]);
        return {
          question: m.question,
          slug: m.slug,
          event: e.title,
          startMs: Date.parse(e.startTime ?? e.endDate ?? ""),
          yesBps: Number.isFinite(mid) ? Math.round(mid * 10_000) : null,
        };
      }),
  );
}

export type Flow = { signatures: number; since: number; latestSlot: number | null };

/** On-chain activity on a World outcome mint since `sinceS` (transfers, trades, redemptions). */
export async function readMintFlow(mainnet: Connection, mint: string, sinceS: number): Promise<Flow> {
  const sigs = await mainnet.getSignaturesForAddress(new PublicKey(mint), { limit: 1000 });
  const recent = sigs.filter((s) => (s.blockTime ?? 0) >= sinceS && !s.err);
  return { signatures: recent.length, since: sinceS, latestSlot: recent[0]?.slot ?? null };
}
