// World market ↔ Kalshi contract. World mirrors Kalshi game lines but puts no ticker or time on
// chain, so the match uses the line itself: team code + spread, or both teams + total.
import { expectedEndMs, type KalshiEvent, type KalshiMarket, kalshiMid } from "./kalshi";

export type WorldLine =
  | { type: "spread"; team: string; line: number }
  | { type: "total"; away: string; home: string; line: number };

/** World team codes that differ from Kalshi's. Extend when the matcher logs a miss. */
export const TEAM_ALIASES: Record<string, string> = { MON: "MTL" };
const alias = (code: string) => TEAM_ALIASES[code] ?? code;

/** "EDM Oilers -3.5 (Yes)" + symbol "EDM35-Y" → spread; "NYJ@LAC Over 41.5 (Yes)" → total. */
export function parseWorldLine(name: string, symbol: string): WorldLine | null {
  const total = name.match(/^([A-Z]{2,4})@([A-Z]{2,4}) Over (\d+(?:\.5)?) \(Yes\)$/);
  if (total?.[1] && total[2] && total[3]) {
    return { type: "total", away: alias(total[1]), home: alias(total[2]), line: Number(total[3]) };
  }
  const spread = name.match(/^([A-Z]{2,4}) .+ -(\d+(?:\.5)?) \(Yes\)$/);
  const code = symbol.match(/^([A-Z]{2,4})\d+-Y$/);
  if (spread?.[1] && spread[2] && code?.[1] === spread[1]) {
    return { type: "spread", team: alias(spread[1]), line: Number(spread[2]) };
  }
  return null;
}

export type KalshiLine = WorldLine & { league: string; market: KalshiMarket; event: KalshiEvent };

/** League from the series ticker: KXNHLSPREAD → NHL. */
function leagueOf(event: KalshiEvent): string | null {
  const series = event.series_ticker ?? event.event_ticker.split("-")[0] ?? "";
  return series.match(/^KX([A-Z]+?)(SPREAD|TOTAL)$/)?.[1] ?? null;
}

/** Both team codes from "CIN vs CLE (Dec 6)". */
function teamsOf(event: KalshiEvent): [string, string] | null {
  const m = event.sub_title.match(/^([A-Z]{2,4}) vs ([A-Z]{2,4})\b/);
  return m?.[1] && m[2] ? [m[1], m[2]] : null;
}

export function kalshiLines(events: KalshiEvent[]): KalshiLine[] {
  const out: KalshiLine[] = [];
  for (const event of events) {
    const league = leagueOf(event);
    const teams = teamsOf(event);
    if (!league || !teams) continue;
    const isTotal = event.event_ticker.split("-")[0]?.endsWith("TOTAL");
    for (const market of event.markets) {
      if (market.floor_strike == null) continue;
      if (isTotal) {
        out.push({
          type: "total",
          away: teams[0],
          home: teams[1],
          line: market.floor_strike,
          league,
          market,
          event,
        });
      } else {
        const team = market.ticker.split("-").at(-1)?.replace(/\d+$/, "");
        if (team) out.push({ type: "spread", team, line: market.floor_strike, league, market, event });
      }
    }
  }
  return out;
}

const sameTeams = (a: [string, string], b: [string, string]) =>
  (a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]);

export type Match = { line: KalshiLine; midBps: number; endMs: number };

/** Kalshi contracts with the same line closing inside the horizon (any book). */
export function lineCandidates(
  world: WorldLine,
  lines: KalshiLine[],
  nowMs: number,
  horizonMs: number,
  league: string | null = null,
): KalshiLine[] {
  return lines.filter((k) => {
    if (league && k.league !== league) return false;
    if (k.type !== world.type || k.line !== world.line) return false;
    const end = expectedEndMs(k.market);
    if (!(end > nowMs && end - nowMs <= horizonMs)) return false;
    if (world.type === "spread" && k.type === "spread") return k.team === world.team;
    if (world.type === "total" && k.type === "total")
      return sameTeams([world.away, world.home], [k.away, k.home]);
    return false;
  });
}

/** One candidate with a two-sided book becomes a match; none or several do not. */
export function toMatch(candidates: KalshiLine[]): Match | null {
  const [only] = candidates;
  if (candidates.length !== 1 || !only) return null;
  const midBps = kalshiMid(only.market);
  return midBps === null ? null : { line: only, midBps, endMs: expectedEndMs(only.market) };
}

/**
 * The single Kalshi contract with the same line, closing inside the horizon, with a two-sided
 * book. `league` narrows the search when World's metadata names it. Ambiguity returns null.
 */
export function matchWorldLine(
  world: WorldLine,
  lines: KalshiLine[],
  nowMs: number,
  horizonMs: number,
  league: string | null = null,
): Match | null {
  return toMatch(lineCandidates(world, lines, nowMs, horizonMs, league));
}
