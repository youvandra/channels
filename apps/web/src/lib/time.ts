/** Seconds until `ts` as "6h 12m", "12m" or "now". */
export function untilText(ts: number, now: number): string {
  const s = Math.max(0, ts - now);
  if (s < 60) return "now";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h ? `${h}h ${m}m` : `${m}m`;
}

export const nowS = () => Math.floor(Date.now() / 1000);
