// Off-chain significance for the scoreboard (docs/spec/scoring.md "Significance"). Pure functions;
// the indexer feeds them from PostEvents and PriceEvents. Probabilities are basis points.

export type Step = { ts: number; bps: number };

export type RoomPath = {
  openTs: number;
  lockTs: number;
  outcomeBps: number;
  /** Market price at room open (RoomCreated.first_m). */
  firstM: number;
  /** Price ticks, any order. */
  ticks: Step[];
  /** This forecaster's posts (clamped q), any order. Before the first post q = m. */
  posts: Step[];
};

const clampM = (bps: number) => Math.min(9999, Math.max(1, bps)) / 10_000;

/** Value of the last step at or before `ts`, or `fallback`. Steps sorted by ts. */
function at(steps: Step[], ts: number, fallback: number | null): number | null {
  let v = fallback;
  for (const s of steps) {
    if (s.ts > ts) break;
    v = s.bps;
  }
  return v;
}

/**
 * e_room = exp(ℓ), ℓ = (1/T) ∫ [ y·ln(q'/m) + (1 − y)·ln((1 − q')/(1 − m)) ] dt over [open, lock],
 * with q' = m + ½(q − m). Both paths are step functions, so the integral is a sum.
 */
export function roomEValue(p: RoomPath): number {
  const T = p.lockTs - p.openTs;
  if (T <= 0) return 1;
  const y = p.outcomeBps / 10_000;
  const ticks = [...p.ticks].sort((a, b) => a.ts - b.ts);
  const posts = [...p.posts].sort((a, b) => a.ts - b.ts);
  const cuts = [
    ...new Set([
      p.openTs,
      p.lockTs,
      ...[...ticks, ...posts].map((s) => s.ts).filter((t) => t > p.openTs && t < p.lockTs),
    ]),
  ].sort((a, b) => a - b);
  let integral = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const t0 = cuts[i] as number;
    const dt = (cuts[i + 1] as number) - t0;
    const m = clampM(at(ticks, t0, p.firstM) ?? p.firstM);
    const qRaw = at(posts, t0, null);
    const q = qRaw === null ? m : qRaw / 10_000;
    const qh = m + (q - m) / 2;
    integral += dt * (y * Math.log(qh / m) + (1 - y) * Math.log((1 - qh) / (1 - m)));
  }
  return Math.exp(integral / T);
}

export type ScoredRoom = { openTs: number; lockTs: number; eRoom: number };

/**
 * Rooms whose [open, lock] windows overlap form one window (concurrent Up rooms, same-night games);
 * a window's value is the mean of its rooms' e-values, and window values multiply into W.
 */
export function windows(rooms: ScoredRoom[]): { count: number; w: number } {
  const sorted = [...rooms].sort((a, b) => a.openTs - b.openTs);
  let count = 0;
  let w = 1;
  let i = 0;
  while (i < sorted.length) {
    let end = (sorted[i] as ScoredRoom).lockTs;
    const group: number[] = [];
    while (i < sorted.length && (sorted[i] as ScoredRoom).openTs < end) {
      const r = sorted[i] as ScoredRoom;
      group.push(r.eRoom);
      end = Math.max(end, r.lockTs);
      i++;
    }
    if (group.length === 0) {
      group.push((sorted[i] as ScoredRoom).eRoom);
      i++;
    }
    w *= group.reduce((a, b) => a + b, 0) / group.length;
    count++;
  }
  return { count, w };
}

export type Label = "insufficient" | "notSignificant" | "holdsUp";

/** k = house agents registered, every version counted. */
export function label(windowCount: number, w: number, k: number, minWindows: number, target: number): Label {
  if (windowCount < minWindows) return "insufficient";
  return w >= target / Math.max(1, k) ? "holdsUp" : "notSignificant";
}

/** Mean and a normal 95% interval of per-room scores (S x 1e8); the interval needs 2+ rooms. */
export function meanCi(values: number[]): { mean: number; ci: [number, number] | null } {
  const n = values.length;
  if (n === 0) return { mean: 0, ci: null };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { mean, ci: null };
  const sd = Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1));
  const half = (1.96 * sd) / Math.sqrt(n);
  return { mean, ci: [mean - half, mean + half] };
}
