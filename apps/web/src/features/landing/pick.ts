// Which room the landing shows (T19). A room taking calls with an agent call is the best demo;
// with none, the newest room that already has calls (even if it stopped taking them), then the
// latest result, and only then an empty room taking calls.

export type Pickable = { address: string; agentsBps: number | null; posts: number; lockTs: number };

/** `callable` is already in rooms-index order (widest gap first). */
export function pickShown<T extends Pickable>(callable: T[], stopped: T[], resolved: T[]): T | undefined {
  const withAgent = callable.find((r) => r.agentsBps !== null);
  const recent = stopped.filter((r) => r.posts > 0).sort((a, b) => b.lockTs - a.lockTs)[0];
  return withAgent ?? recent ?? resolved[0] ?? callable[0];
}
