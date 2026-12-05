// Pure parts of the agents: triggers, rule values, the clamp and the claim limit.
import { upFairBps } from "@app/venues";
import type { AgentsConfig } from "./spec";

const YEAR_MIN = 525_600;

/** Annualized volatility of one-minute closes (stdev of log returns × √minutes per year). */
export function realizedVol(closes: number[]): number {
  const r: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const a = closes[i - 1];
    const b = closes[i];
    if (a && b && a > 0 && b > 0) r.push(Math.log(b / a));
  }
  if (r.length < 2) return Number.NaN;
  const mean = r.reduce((s, x) => s + x, 0) / r.length;
  const variance = r.reduce((s, x) => s + (x - mean) ** 2, 0) / (r.length - 1);
  return Math.sqrt(variance * YEAR_MIN);
}

export type QuantRead = { spot: number; open: number; secondsLeft: number; closes: number[] };

export function quantFair(c: AgentsConfig, read: QuantRead): { vol: number; fairBps: number } {
  const measured = realizedVol(read.closes);
  const vol = Math.max(c.quant.volFloor, Number.isFinite(measured) ? measured : c.quant.volFloor);
  return { vol, fairBps: upFairBps(read.spot, read.open, read.secondsLeft, vol) };
}

export function quantTrigger(c: AgentsConfig, fairBps: number, mBps: number): boolean {
  return Math.abs(fairBps - mBps) >= c.quant.minGapBps;
}

export function flowTilt(yesTx: number, noTx: number): number {
  const total = yesTx + noTx;
  return total === 0 ? 0 : (yesTx - noTx) / total;
}

export function flowTrigger(c: AgentsConfig, yesTx: number, noTx: number): boolean {
  return yesTx + noTx >= c.chainFlow.minTx && Math.abs(flowTilt(yesTx, noTx)) >= c.chainFlow.minTilt;
}

export function flowRule(c: AgentsConfig, mBps: number, yesTx: number, noTx: number): number {
  return Math.round(mBps + c.chainFlow.tiltStepBps * flowTilt(yesTx, noTx));
}

/** `lastActedBps` is the Polymarket price when the agent last acted in this room (null: never). */
export function crossTrigger(
  c: AgentsConfig,
  polyBps: number,
  mBps: number,
  lastActedBps: number | null,
): boolean {
  const gap = Math.abs(polyBps - mBps) >= c.crossMarket.minGapBps;
  const moved = lastActedBps === null || Math.abs(polyBps - lastActedBps) >= c.crossMarket.minMoveBps;
  return gap && moved;
}

/** Game lines carry the team nickname between the code and the line: "DET Red Wings -2.5". */
export function lineParts(title: string): { nickname: string; line: string } | null {
  const head = title.split(" · ")[0] ?? "";
  const m = head.match(/^[A-Z]{2,4} (.+?) ([+-]?\d+(?:\.\d+)?)$/);
  return m?.[1] && m[2] ? { nickname: m[1], line: m[2] } : null;
}

/** Polymarket games start this long before Kalshi's expected expiration at most. */
const GAME_SPAN_MS = 12 * 3_600_000;

/**
 * The Polymarket market for the same line: in an event starting within 12 h before the room
 * closes, its question names the nickname and the line ("Spread: Red Wings (-1.5)").
 */
export function matchPolymarket<T extends { question: string; yesBps: number | null; startMs: number }>(
  title: string,
  closeTs: number,
  markets: T[],
): T | null {
  const parts = lineParts(title);
  if (!parts) return null;
  const closeMs = closeTs * 1000;
  const hits = markets.filter(
    (m) =>
      m.yesBps !== null &&
      m.startMs <= closeMs &&
      m.startMs >= closeMs - GAME_SPAN_MS &&
      m.question.includes(parts.nickname) &&
      m.question.includes(`(${parts.line})`),
  );
  return hits.length === 1 ? (hits[0] ?? null) : null;
}

const ASSET_WORDS: Record<string, string> = { BTC: "bitcoin", ETH: "ethereum", SOL: "solana" };

/** What NewsHound searches for, or null when the room names nothing searchable. */
export function newsQuery(title: string, asset: string | null): string | null {
  if (asset) return ASSET_WORDS[asset] ?? null;
  const parts = lineParts(title);
  return parts ? `"${parts.nickname}"` : null;
}

export function unseen<T extends { url: string; seenAt: number }>(
  c: AgentsConfig,
  items: T[],
  seen: Set<string>,
  nowMs: number,
): T[] {
  return items
    .filter((i) => !seen.has(i.url) && nowMs - i.seenAt <= c.newsHound.maxAgeS * 1000)
    .slice(0, c.newsHound.maxHeadlines);
}

/** Within `maxStepBps` of the current call, then within the program's clamp range. */
export function clampCall(
  pBps: number,
  currentBps: number,
  maxStepBps: number,
  qMin = 200,
  qMax = 9_800,
): number {
  const stepped = Math.min(currentBps + maxStepBps, Math.max(currentBps - maxStepBps, Math.round(pBps)));
  return Math.min(qMax, Math.max(qMin, stepped));
}

/** At most `max` UTF-8 bytes, cut on a character boundary. */
export function fitClaim(text: string, max = 140): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const enc = new TextEncoder();
  if (enc.encode(clean).length <= max) return clean;
  let out = "";
  for (const ch of clean) {
    if (enc.encode(`${out + ch}…`).length > max) break;
    out += ch;
  }
  return `${out}…`;
}

export type Trigger = { kind: 0 | 1; lockTs: number; createdS: number };

/** llm-budget.md queue order: lock soonest, main before control, older first; stale ones dropped. */
export function queueOrder<T extends Trigger>(items: T[], nowS: number, maxAgeS: number): T[] {
  return items
    .filter((t) => nowS - t.createdS <= maxAgeS)
    .sort((a, b) => a.lockTs - b.lockTs || b.kind - a.kind || a.createdS - b.createdS);
}
