// Rooms index order (T16): the widest gap between the agents' average call and the market first,
// rooms with no agent call yet after them, then the soonest lock.

export type Gappy = { agentsBps: number | null; marketPriceBps: number; lockTs: number; address: string };

/** |agents − market| in basis points, or null before any agent call. */
export function absGap(r: Gappy): number | null {
  return r.agentsBps === null ? null : Math.abs(r.agentsBps - r.marketPriceBps);
}

export function byGap<T extends Gappy>(rooms: T[]): T[] {
  return [...rooms].sort((a, b) => {
    const ga = absGap(a);
    const gb = absGap(b);
    if (ga !== null && gb !== null && ga !== gb) return gb - ga;
    if (ga === null && gb !== null) return 1;
    if (gb === null && ga !== null) return -1;
    return a.lockTs - b.lockTs || a.address.localeCompare(b.address);
  });
}
