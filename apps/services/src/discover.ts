// Which World markets can become rooms (D4): crypto Up hours as control, and game lines whose
// Kalshi twin has a two-sided book as main rooms, all closing within 48 h.
import { keeper, venues } from "@app/config/constants";
import {
  type KalshiLine,
  kalshiLines,
  lineCandidates,
  listKalshiEvents,
  listWorldMarkets,
  parseWorldLine,
  readTokenNames,
  readWorldMetadata,
  toMatch,
  type WorldMarket,
} from "@app/venues";
import { type Connection, PublicKey } from "@solana/web3.js";
import type { RoomSource } from "./registry";

export type Candidate = {
  worldMarket: string;
  title: string;
  kind: 0 | 1;
  openTs: number;
  closeTs: number;
  firstM: number;
  source: RoomSource;
  sourceRef: string;
};

const HOUR_MS = 3_600_000;
const CONTROL = new Set<string>(keeper.controlAssets);

/** One Kalshi contract and every unresolved World market with the same line. */
export type MainGroup = {
  ticker: string;
  title: string;
  midBps: number;
  endMs: number;
  worldMarkets: string[];
};

export type Discovery = { control: Candidate[]; main: MainGroup[]; unmatched: string[] };

export async function discover(mainnet: Connection, nowMs: number): Promise<Discovery> {
  const markets = (await listWorldMarkets(mainnet)).filter((m) => !m.resolved);
  const names = await readTokenNames(
    mainnet,
    markets.map((m) => m.yesMint),
  );
  const control = controlCandidates(markets, names, nowMs);
  const { main, unmatched } = await mainCandidates(markets, names, nowMs);
  return { control, main, unmatched };
}

type Names = Awaited<ReturnType<typeof readTokenNames>>;

function controlCandidates(markets: WorldMarket[], names: Names, nowMs: number): Candidate[] {
  const out: Candidate[] = [];
  for (const m of markets) {
    if (!m.window) continue;
    const { startMs, endMs } = m.window;
    if (endMs - startMs !== keeper.controlWindowS * 1000) continue;
    // create_room refuses an open time more than 300 s in the past.
    if (startMs < nowMs - 240_000 || startMs > nowMs + 3 * HOUR_MS) continue;
    const asset = names.get(m.yesMint)?.symbol.replace(/-UP$/, "");
    if (!asset || !CONTROL.has(asset)) continue;
    const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);
    out.push({
      worldMarket: m.address,
      title: `${asset} Up ${hhmm(startMs)}–${hhmm(endMs)} UTC`,
      kind: 0,
      openTs: startMs / 1000,
      closeTs: endMs / 1000,
      firstM: 5_000,
      source: {
        type: "spot",
        asset: asset as "BTC" | "ETH" | "SOL",
        windowStartS: startMs / 1000,
        windowEndS: endMs / 1000,
      },
      sourceRef: `spot:${asset}-USD`,
    });
  }
  return out.sort((a, b) => a.openTs - b.openTs);
}

async function mainCandidates(
  markets: WorldMarket[],
  names: Names,
  nowMs: number,
): Promise<{ main: MainGroup[]; unmatched: string[] }> {
  const lines: KalshiLine[] = [];
  for (const series of venues.kalshiSeries) lines.push(...kalshiLines(await listKalshiEvents(series)));
  const horizon = keeper.mainMaxHoursToClose * HOUR_MS;
  const groups = new Map<string, MainGroup>();
  const unmatched: string[] = [];
  for (const m of markets) {
    if (m.window) continue;
    const token = names.get(m.yesMint);
    const line = token && parseWorldLine(token.name, token.symbol);
    if (!token || !line) continue;
    let candidates = lineCandidates(line, lines, nowMs, horizon);
    if (candidates.length > 1) {
      // Same code in two leagues (DAL, DET…): the metadata image names World's league.
      const league = await readWorldMetadata(token.uri).then(
        (x) => x.league,
        () => null,
      );
      candidates = league ? candidates.filter((k) => k.league === league) : [];
    }
    const hit = toMatch(candidates);
    if (!hit) {
      unmatched.push(token.name);
      continue;
    }
    const ticker = hit.line.market.ticker;
    const group = groups.get(ticker);
    if (group) group.worldMarkets.push(m.address);
    else {
      groups.set(ticker, {
        ticker,
        title: `${token.name.replace(/ \(Yes\)$/, "")} · ${hit.line.event.sub_title}`,
        midBps: hit.midBps,
        endMs: hit.endMs,
        worldMarkets: [m.address],
      });
    }
  }
  return { main: [...groups.values()].sort((a, b) => a.endMs - b.endMs), unmatched };
}

/** World lists a line for a game a few days ahead; older same-name markets are earlier games. */
const MAX_LEAD_MS = 10 * 24 * HOUR_MS;
const SAME_BATCH_MS = 6 * HOUR_MS;

async function createdMs(mainnet: Connection, address: string): Promise<number | null> {
  const sigs = await mainnet.getSignaturesForAddress(new PublicKey(address), { limit: 1000 });
  const first = sigs.at(-1);
  return sigs.length < 1000 && first?.blockTime ? first.blockTime * 1000 : null;
}

/**
 * World puts no date on a game market, and unresolved markets from earlier games keep the same
 * name. The World market for this Kalshi game is the newest one, created within ten days before
 * the game, with no other same-name market created close to it. Otherwise: no room.
 */
export async function pickWorldMarket(mainnet: Connection, g: MainGroup): Promise<string | null> {
  const dated: { address: string; created: number }[] = [];
  for (const address of g.worldMarkets) {
    const created = await createdMs(mainnet, address);
    if (created !== null) dated.push({ address, created });
  }
  dated.sort((a, b) => b.created - a.created);
  const [newest, next] = dated;
  if (!newest || newest.created < g.endMs - MAX_LEAD_MS || newest.created > g.endMs) return null;
  if (next && newest.created - next.created < SAME_BATCH_MS) return null;
  return newest.address;
}

export function mainCandidate(g: MainGroup, worldMarket: string, nowMs: number): Candidate {
  return {
    worldMarket,
    title: g.title,
    kind: 1,
    openTs: Math.floor(nowMs / 1000),
    closeTs: Math.floor(g.endMs / 1000),
    firstM: g.midBps,
    source: { type: "kalshi", ticker: g.ticker },
    sourceRef: g.ticker,
  };
}
