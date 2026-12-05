// What the crank does next for one room, decided from chain state alone, so every round is
// idempotent: Open past its lock → finalize; Resolved → score each call, return each call's
// rent, then the room's; Void → return each call's rent, then the room's.
import { RoomStatus } from "@app/sdk";
import { decodeWorldMarket } from "@app/venues";

export type RoomState = {
  status: number;
  lockTs: number;
  forecasters: number;
  scored: number;
};

export type CallState = { key: string; forecaster: string; scored: boolean; payer: string };

export type Step =
  | { kind: "finalize" }
  | { kind: "score"; call: CallState }
  | { kind: "closeCall"; call: CallState }
  | { kind: "closeRoom" };

export function plan(room: RoomState, calls: CallState[], nowS: number): Step[] {
  if (room.status === RoomStatus.Open) return nowS >= room.lockTs ? [{ kind: "finalize" }] : [];
  if (room.status === RoomStatus.Resolved) {
    const steps: Step[] = [];
    let scored = room.scored;
    for (const call of calls) {
      if (!call.scored) {
        steps.push({ kind: "score", call });
        scored++;
      }
      steps.push({ kind: "closeCall", call });
    }
    if (scored === room.forecasters) steps.push({ kind: "closeRoom" });
    return steps;
  }
  if (room.status === RoomStatus.Void) {
    // On a void room, closing a call counts it as released (room.scored += 1).
    const steps: Step[] = calls.map((call) => ({ kind: "closeCall", call }));
    if (room.scored + calls.length === room.forecasters) steps.push({ kind: "closeRoom" });
    return steps;
  }
  // Closed: waiting for the resolver (or an admin void after close + void_after_s).
  return [];
}

/** World's YES payout in bps, or null while the market is still open. */
export function outcomeOf(data: Uint8Array, address: string): number | null {
  const m = decodeWorldMarket(address, data);
  if (!m) throw new Error(`${address} is not a World market account`);
  if (!m.resolved) return null;
  if (m.payoutBps > 10_000) throw new Error(`${address} payout ${m.payoutBps} bps is out of range`);
  return m.payoutBps;
}
