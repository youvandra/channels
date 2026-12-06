// The gap alert rule, shared by the Telegram bot and the app's notifications (KONSEP §6), so
// the two channels can never disagree about when a gap is worth a word.
import { roomPage, telegram } from "@app/config/constants";

const DAY = 86_400;

/** An open room as the alert rule sees it: the market price and each house agent's latest call. */
export type AlertRoom = {
  address: string;
  title: string;
  lockTs: number;
  marketBps: number;
  marketTs: number;
  agentQs: number[];
};

export type Alert = {
  room: AlertRoom;
  agentsBps: number;
  gapBps: number;
  thresholdBps: number;
};

/**
 * Alert when the house agents' average is further from the market than trading costs plus
 * `sigmas` standard errors of that average: gap > fee + 2σ/√n. Needs 2+ agents, a fresh price,
 * and the room still taking calls.
 */
export function alertFor(r: AlertRoom, now: number): Alert | null {
  const n = r.agentQs.length;
  if (n < telegram.minAgents) return null;
  if (now >= r.lockTs || now - r.marketTs > roomPage.staleAfterS) return null;
  const mean = r.agentQs.reduce((a, b) => a + b, 0) / n;
  const variance = r.agentQs.reduce((a, q) => a + (q - mean) ** 2, 0) / (n - 1);
  const se = Math.sqrt(variance / n);
  const gapBps = Math.round(mean - r.marketBps);
  const thresholdBps = Math.round(telegram.feeBps + telegram.sigmas * se);
  if (Math.abs(gapBps) <= thresholdBps) return null;
  return { room: r, agentsBps: Math.round(mean), gapBps, thresholdBps };
}

/** Under the daily cap and past the cooldown, given the times of alerts already sent. */
export function canAlert(sentTs: number[], now: number): boolean {
  const dayStart = now - (now % DAY);
  if (sentTs.filter((t) => t >= dayStart).length >= telegram.alertsPerDay) return false;
  const last = Math.max(Number.NEGATIVE_INFINITY, ...sentTs);
  return now - last >= telegram.alertCooldownS;
}

/** The strongest alert among rooms not alerted before, or null. */
export function pickAlert(rooms: AlertRoom[], alerted: Set<string>, now: number): Alert | null {
  let best: Alert | null = null;
  for (const r of rooms) {
    if (alerted.has(r.address)) continue;
    const a = alertFor(r, now);
    if (a && (!best || Math.abs(a.gapBps) - a.thresholdBps > Math.abs(best.gapBps) - best.thresholdBps))
      best = a;
  }
  return best;
}
