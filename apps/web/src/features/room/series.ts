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
 * grid with a fixed step: then equal widths are equal time, and the time still to come in an
 * open room takes its real share of the width. 15 s keeps the market's real shape (ticks come
 * about every 60 s) without the one-minute staircase.
 */
const GRID_S = 15;

/** The grid slot that holds `ts` (floor: a value never shows before it happened). */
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
 * The market on the grid, in percent: a straight line between real ticks (a price moves between
 * them, it does not jump), the last price held until `until`, null before the first tick and in
 * the future. Each tick sits exactly on its own value, so "market was X" in the feed is the line.
 */
export function sampleMarket(points: Point[], slots: number[], until: number): (number | null)[] {
  const sorted = [...points].sort((a, b) => a.ts - b.ts);
  let i = 0;
  return slots.map((t) => {
    if (t > until) return null;
    while (i < sorted.length - 1 && (sorted[i + 1]?.ts ?? 0) <= t) i++;
    const a = sorted[i];
    if (!a || a.ts > t) return null;
    const b = sorted[i + 1];
    if (!b || b.ts > until) return a.bps / 100;
    return (a.bps + ((b.bps - a.bps) * (t - a.ts)) / (b.ts - a.ts)) / 100;
  });
}

/**
 * A step series on the grid (the agents' average): each slot holds the last point in or before
 * that slot, so the step and the call's mark land on the same slot. Null before the first point
 * and after `until`.
 */
export function sampleSteps(points: Point[], slots: number[], until: number): (number | null)[] {
  const sorted = [...points].sort((a, b) => a.ts - b.ts);
  const from = slots[0] ?? 0;
  let i = 0;
  let last: number | null = null;
  return slots.map((t) => {
    while (i < sorted.length && slotOf(sorted[i]?.ts ?? 0, from) <= t) {
      last = (sorted[i]?.bps ?? 0) / 100;
      i++;
    }
    return t > until ? null : last;
  });
}

/**
 * The y range to show, in percent: every value in view plus 10 % padding, never narrower than
 * `minSpan` points (so noise does not look like a move) and never outside 0-100.
 */
export function fitRange(values: number[], minSpan = 20): { min: number; max: number } {
  if (!values.length) return { min: 0, max: 100 };
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = Math.min(100, Math.max(minSpan, (hi - lo) * 1.2));
  const mid = (lo + hi) / 2;
  let min = mid - span / 2;
  let max = mid + span / 2;
  if (min < 0) [min, max] = [0, span];
  if (max > 100) [min, max] = [100 - span, 100];
  return { min, max };
}

export type Range = { id: string; label: string; seconds: number | null };

/**
 * Range buttons for a room of `windowS` seconds: hourly rooms zoom to minutes, long rooms to
 * hours; "Window" (null) is the whole room. Rooms differ 9x in length, so one fixed view cannot
 * serve both.
 */
export function ranges(windowS: number): Range[] {
  const short = windowS <= 2 * 3600;
  const a = short ? 15 * 60 : 3600;
  const b = short ? 30 * 60 : 4 * 3600;
  return [
    { id: short ? "15m" : "1h", label: short ? "15m" : "1h", seconds: a },
    { id: short ? "30m" : "4h", label: short ? "30m" : "4h", seconds: b },
    { id: "window", label: "Window", seconds: null },
  ];
}

/**
 * The visible time span for a range: the whole room for "Window"; otherwise the last `seconds`
 * up to now plus a little room on the right, clamped to the room.
 */
export function visibleSpan(
  range: Range,
  room: { openTs: number; closeTs: number },
  from: number,
  now: number,
): { from: number; to: number } {
  if (range.seconds === null || now >= room.closeTs) return { from, to: room.closeTs };
  const to = Math.min(room.closeTs, now + Math.round(range.seconds * 0.1));
  return { from: Math.max(from, to - range.seconds), to };
}
