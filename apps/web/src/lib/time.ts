/**
 * Seconds until `ts` as "6h 12m" or "12m", and in the last 10 minutes as a clock that counts
 * every second ("9:41", "0:07"): urgency shows only when time is short (KONSEP §6).
 */
export function untilText(ts: number, now: number): string {
  const s = Math.max(0, ts - now);
  if (s < 600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h ? `${h}h ${m}m` : `${m}m`;
}

export const nowS = () => Math.floor(Date.now() / 1000);

/** A moment in the reader's own zone: "14:05" today, "7 Dec 14:05" on any other day. */
export function clock(ts: number, today = nowS()): string {
  const d = new Date(ts * 1000);
  const hm = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  if (d.toDateString() === new Date(today * 1000).toDateString()) return hm;
  return `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${hm}`;
}
