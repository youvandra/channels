// Read-only inputs for the house agents (T08). Never shown as venue cards.
import { venues } from "@app/config/constants";
import { type Connection, PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { getJson } from "./http";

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

/** Recent English news for a query, newest first. */
export async function readNews(query: string, max = 20, timespan = "24h"): Promise<NewsItem[]> {
  const q = encodeURIComponent(`${query} sourcelang:english`);
  const url = `${venues.gdeltApi}?query=${q}&mode=artlist&format=json&sort=datedesc&maxrecords=${max}&timespan=${timespan}`;
  const { json } = await getJson(url);
  return gdeltSchema.parse(json).articles.map((a) => ({
    url: a.url,
    title: a.title,
    seenAt: gdeltTime(a.seendate),
    domain: a.domain ?? new URL(a.url).hostname,
  }));
}

const polySchema = z.array(
  z.object({
    question: z.string(),
    slug: z.string(),
    endDate: z.string().optional(),
    outcomePrices: z.string().optional(),
    bestBid: z.number().optional(),
    bestAsk: z.number().optional(),
  }),
);
export type PolyMarket = { question: string; slug: string; endMs: number; yesBps: number | null };

/** Open Polymarket markets whose question matches `text`, with the YES price in bps. */
export async function searchPolymarket(text: string, limit = 10): Promise<PolyMarket[]> {
  const url = `${venues.polymarketGammaApi}/markets?closed=false&limit=${limit}&search=${encodeURIComponent(text)}`;
  const { json } = await getJson(url);
  return polySchema.parse(json).map((m) => {
    const prices = m.outcomePrices ? (JSON.parse(m.outcomePrices) as string[]) : [];
    const mid = m.bestBid != null && m.bestAsk != null ? (m.bestBid + m.bestAsk) / 2 : Number(prices[0]);
    return {
      question: m.question,
      slug: m.slug,
      endMs: m.endDate ? Date.parse(m.endDate) : Number.NaN,
      yesBps: Number.isFinite(mid) ? Math.round(mid * 10_000) : null,
    };
  });
}

export type Flow = { signatures: number; since: number; latestSlot: number | null };

/** On-chain activity on a World outcome mint since `sinceS` (transfers, trades, redemptions). */
export async function readMintFlow(mainnet: Connection, mint: string, sinceS: number): Promise<Flow> {
  const sigs = await mainnet.getSignaturesForAddress(new PublicKey(mint), { limit: 1000 });
  const recent = sigs.filter((s) => (s.blockTime ?? 0) >= sinceS && !s.err);
  return { signatures: recent.length, since: sinceS, latestSlot: recent[0]?.slot ?? null };
}
