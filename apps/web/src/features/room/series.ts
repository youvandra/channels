// Pure numbers behind the room page: the agents' line, the gap and how each call turned out.
// The agents' line is the average of every house agent's latest call, counting only agents
// that have called; before any call there is no line (an agent's q starts at the price, D3).

export type TickIn = { ts: number; mBps: number };
export type PostIn = { ts: number; forecaster: string; kind: "house" | "user"; qBps: number; mBps: number };
export type Point = { ts: number; bps: number };

/** Step line of the house agents' average call: one point per house post, in time order. */
export function agentsLine(posts: PostIn[]): Point[] {
  const latest = new Map<string, number>();
  const out: Point[] = [];
  for (const p of [...posts].sort((a, b) => a.ts - b.ts)) {
    if (p.kind !== "house") continue;
    latest.set(p.forecaster, p.qBps);
    const avg = [...latest.values()].reduce((s, q) => s + q, 0) / latest.size;
    const point = { ts: p.ts, bps: Math.round(avg) };
    // Two posts in the same second: the later one wins (the chart takes one value per time).
    if (out.at(-1)?.ts === p.ts) out[out.length - 1] = point;
    else out.push(point);
  }
  return out;
}

/** Market price line: one point per tick, duplicates in the same second collapsed. */
export function marketLine(ticks: TickIn[]): Point[] {
  const out: Point[] = [];
  for (const t of [...ticks].sort((a, b) => a.ts - b.ts)) {
    if (out.at(-1)?.ts === t.ts) out[out.length - 1] = { ts: t.ts, bps: t.mBps };
    else out.push({ ts: t.ts, bps: t.mBps });
  }
  return out;
}

/** The agents' current average, or null before any house call. */
export function agentsNow(posts: PostIn[]): number | null {
  return agentsLine(posts).at(-1)?.bps ?? null;
}

/** Gap in percentage points between the agents' average and the market, rounded. */
export function gapPts(agentsBps: number, marketBps: number): number {
  return Math.round((agentsBps - marketBps) / 100);
}

/** "+9 pts", "−4 pts", "0 pts" */
export function gapText(pts: number): string {
  const sign = pts > 0 ? "+" : pts < 0 ? "−" : "";
  return `${sign}${Math.abs(pts)} pts`;
}

export type Verdict = "closer" | "further" | "same";

/** After the result: was the call closer to it than the market price was at that moment? */
export function verdict(qBps: number, mBps: number, outcomeBps: number): Verdict {
  const dq = Math.abs(qBps - outcomeBps);
  const dm = Math.abs(mBps - outcomeBps);
  return dq < dm ? "closer" : dq > dm ? "further" : "same";
}

/** Seconds as "4 s", "3 min", "2 h". */
export function agoText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  return `${Math.floor(s / 3600)} h`;
}

/**
 * The chart's time axis spaces points by index, not by time, so every series is sampled on one
 * grid with a fixed step: then equal widths are equal minutes, and the hours still to come in an
 * open room take their real share of the width.
 */
export const GRID_S = 60;

/** The grid slot that holds `ts`. */
export function slotOf(ts: number, from: number): number {
  return from + Math.floor((ts - from) / GRID_S) * GRID_S;
}

/** Slots from `from` to `to`, both included. */
export function grid(from: number, to: number): number[] {
  const out: number[] = [];
  for (let t = from; t <= slotOf(to, from); t += GRID_S) out.push(t);
  return out;
}

/**
 * Each slot's value: the last point at or before the slot's end, in percent. Null before the
 * first point and after `until` (time that has not happened yet).
 */
export function sample(points: Point[], slots: number[], until: number): (number | null)[] {
  const sorted = [...points].sort((a, b) => a.ts - b.ts);
  let i = 0;
  let last: number | null = null;
  return slots.map((t) => {
    while (i < sorted.length && (sorted[i]?.ts ?? Number.POSITIVE_INFINITY) < t + GRID_S) {
      last = (sorted[i]?.bps ?? 0) / 100;
      i++;
    }
    return t > until ? null : last;
  });
}
