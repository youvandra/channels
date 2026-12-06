import { type AlertRoom, alertFor, canAlert } from "@app/core/alert";
import { copy } from "@app/core/copy";
import { callText, marketText } from "@app/core/encoding";
import { useSyncExternalStore } from "react";
import type { Room } from "./api";

// In-app notifications (KONSEP §6, expert-engineer §5). Rooms you follow (opened in the last
// 24 h, or called in) are diffed on every poll; what changed becomes a note in the Activity
// inbox, and the few that need you now also show as a toast. The room you are looking at never
// toasts: its own feed and chart already show the change. The gap alert is the bot's own rule
// with the bot's caps (3 a day, 30 min apart), so the two channels never disagree.

type NoteKind = "resolve" | "lockSoon" | "calls" | "gap" | "yourCall";
export type Note = {
  key: string;
  kind: NoteKind;
  room: string;
  title: string;
  text: string;
  ts: number;
  read: boolean;
};
/** A note that also asks for attention now. */
export type Event = Omit<Note, "read" | "ts"> & { toast: boolean };

export type Snapshot = { at: number; rooms: Map<string, Room> };

const LOCK_SOON_S = 300;

/** What changed in followed rooms between two polls. Pure: the rules live here, tested. */
export function diffRooms(prev: Snapshot, next: Room[], now: number, watched: Set<string>): Event[] {
  const out: Event[] = [];
  for (const r of next) {
    if (!watched.has(r.address)) continue;
    const p = prev.rooms.get(r.address);
    if (!p) continue; // first sight: nothing "happened", we just learned about it
    const title = r.market.title;
    if (r.status === "resolved" && p.status !== "resolved" && r.outcomeBps !== null) {
      const yes = r.outcomeBps >= 5000;
      out.push({
        key: `resolve:${r.address}`,
        kind: "resolve",
        room: r.address,
        title,
        text: yes ? copy.room.resolvedYes : copy.room.resolvedNo,
        toast: true,
      });
    }
    if (r.posts > p.posts) {
      const n = r.posts - p.posts;
      out.push({
        key: `calls:${r.address}:${r.posts}`,
        kind: "calls",
        room: r.address,
        title,
        text: `${n} ${n === 1 ? copy.room.newCall : copy.room.newCalls}`,
        toast: false,
      });
    }
    const open = r.status === "open" && now < r.lockTs;
    if (open && p.lockTs - prev.at > LOCK_SOON_S && r.lockTs - now <= LOCK_SOON_S) {
      out.push({
        key: `lock5:${r.address}`,
        kind: "lockSoon",
        room: r.address,
        title,
        text: copy.notes.lockSoon,
        toast: true,
      });
    }
  }
  return out;
}

/** The bot's gap rule on a followed room we hold detail for; the caps are checked by the caller. */
export function gapEvent(r: AlertRoom, now: number): Event | null {
  const a = alertFor(r, now);
  if (!a) return null;
  const side = a.gapBps > 0 ? "above" : "below";
  return {
    key: `gap:${r.address}:${side}`,
    kind: "gap",
    room: r.address,
    title: r.title,
    text: `${copy.room.agents} ${callText(a.agentsBps)} · ${copy.room.market} ${marketText(r.marketBps)}`,
    toast: true,
  };
}

// ---- Stores: inbox (persisted 7 days), followed rooms (24 h), toasts (in memory) ----

const INBOX = "noyna.inbox.v1";
const WATCH = "noyna.watch.v1";
const KEEP_S = 7 * 86_400;
const FOLLOW_S = 86_400;
const MAX_NOTES = 60;
const MAX_TOASTS = 3;
export const TOAST_MS = 6000;

type Inbox = { notes: Note[]; gapSent: number[] };
const nowS = () => Math.floor(Date.now() / 1000);

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

let inbox: Inbox = load<Inbox>(INBOX, { notes: [], gapSent: [] });
let toasts: Note[] = [];
const listeners = new Set<() => void>();
const emit = () => {
  for (const fn of listeners) fn();
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== INBOX) return;
    inbox = load<Inbox>(INBOX, { notes: [], gapSent: [] });
    fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
};

function save() {
  const cutoff = nowS() - KEEP_S;
  inbox = {
    notes: inbox.notes.filter((n) => n.ts >= cutoff).slice(0, MAX_NOTES),
    gapSent: inbox.gapSent.filter((t) => t >= cutoff),
  };
  localStorage.setItem(INBOX, JSON.stringify(inbox));
  emit();
}

/** Add events to the inbox (deduped by key) and toast the ones that ask for it. */
export function notify(events: Event[], currentRoom: string | null) {
  const ts = nowS();
  const fresh: Note[] = [];
  for (const e of events) {
    if (inbox.notes.some((n) => n.key === e.key)) continue;
    if (e.kind === "gap") {
      if (!canAlert(inbox.gapSent, ts)) continue;
      inbox.gapSent = [...inbox.gapSent, ts];
    }
    const here = e.room === currentRoom;
    const note: Note = {
      key: e.key,
      kind: e.kind,
      room: e.room,
      title: e.title,
      text: e.text,
      ts,
      read: here,
    };
    inbox.notes = [note, ...inbox.notes];
    if (e.toast && !here) fresh.push(note);
  }
  if (!fresh.length && events.length === 0) return;
  toasts = [...fresh, ...toasts].slice(0, MAX_TOASTS);
  save();
}

export function dismissToast(key: string) {
  toasts = toasts.filter((t) => t.key !== key);
  emit();
}

export function markRead(room?: string) {
  if (!inbox.notes.some((n) => !n.read && (!room || n.room === room))) return;
  inbox.notes = inbox.notes.map((n) => (!room || n.room === room ? { ...n, read: true } : n));
  save();
}

export function follow(room: string) {
  const w = load<Record<string, number>>(WATCH, {});
  w[room] = nowS();
  localStorage.setItem(WATCH, JSON.stringify(w));
}

export function followed(now = nowS()): Set<string> {
  const w = load<Record<string, number>>(WATCH, {});
  return new Set(
    Object.entries(w)
      .filter(([, t]) => now - t < FOLLOW_S)
      .map(([a]) => a),
  );
}

const notesOf = () => inbox.notes;
const toastsOf = () => toasts;
const empty: Note[] = [];
export const useNotes = () => useSyncExternalStore(subscribe, notesOf, () => empty);
export const useToasts = () => useSyncExternalStore(subscribe, toastsOf, () => empty);
