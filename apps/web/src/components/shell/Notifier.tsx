import { copy } from "@app/core/copy";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router";
import { type Post, type Room, type Tick, useFinishedRooms, useOpenRooms } from "../../lib/api";
import { setFaviconDot } from "../../lib/favicon";
import {
  diffRooms,
  dismissToast,
  type Event,
  followed,
  gapEvent,
  notify,
  type Snapshot,
  TOAST_MS,
  useNotes,
  useToasts,
} from "../../lib/notify";
import { nowS } from "../../lib/time";

// Watches the room lists the app already polls, turns changes in followed rooms into notes and
// toasts, and keeps the tab title's unread count and the favicon dot. Renders the toast stack.

type Detail = { room: Room; posts: Post[]; ticks: Tick[] };

export function Notifier() {
  const open = useOpenRooms();
  const { closed, resolved } = useFinishedRooms();
  const qc = useQueryClient();
  const where = useLocation().pathname;
  const current = where.startsWith("/app/rooms/") ? (where.split("/")[3] ?? null) : null;
  const prev = useRef<Snapshot | null>(null);

  const stamp = `${open.dataUpdatedAt}|${closed.dataUpdatedAt}|${resolved.dataUpdatedAt}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per poll (`stamp`)
  useEffect(() => {
    const rooms = [...(open.data ?? []), ...(closed.data ?? []), ...(resolved.data ?? [])];
    if (!rooms.length) return;
    const now = nowS();
    const watch = followed(now);
    const events: Event[] = prev.current ? diffRooms(prev.current, rooms, now, watch) : [];
    // The gap rule needs each agent's latest call: only rooms whose detail we hold.
    for (const r of open.data ?? []) {
      if (!watch.has(r.address)) continue;
      const d = qc.getQueryData<Detail>(["room", r.address]);
      if (!d) continue;
      const latest = new Map<string, number>();
      for (const p of d.posts) if (p.kind === "house") latest.set(p.forecaster, p.qBps);
      const e = gapEvent(
        {
          address: r.address,
          title: r.market.title,
          lockTs: r.lockTs,
          marketBps: d.room.marketPriceBps,
          marketTs: d.room.marketPriceTs,
          agentQs: [...latest.values()],
        },
        now,
      );
      if (e) events.push(e);
    }
    // Merge with what we knew: a room missing from this poll keeps its last state.
    const merged = new Map(prev.current?.rooms);
    for (const r of rooms) merged.set(r.address, r);
    prev.current = { at: now, rooms: merged };
    if (events.length) notify(events, current);
  }, [stamp]);

  const unread = useNotes().filter((n) => !n.read).length;
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, "");
    document.title = unread ? `(${unread}) ${base}` : base;
    void setFaviconDot(unread > 0);
  }, [unread]);

  return <Toasts />;
}

function Toasts() {
  const toasts = useToasts();
  return (
    <ol
      aria-label={copy.notes.activity}
      className="pointer-events-none fixed right-4 bottom-4 z-30 flex w-80 flex-col gap-2 max-md:right-3 max-md:bottom-(--tabbar) max-md:left-3 max-md:w-auto max-md:pb-3"
    >
      {toasts.map((t) => (
        <Toast key={t.key} note={t} />
      ))}
    </ol>
  );
}

function Toast({ note }: { note: ReturnType<typeof useToasts>[number] }) {
  const hold = useRef(false);
  useEffect(() => {
    const id = setInterval(() => {
      if (!hold.current) dismissToast(note.key);
    }, TOAST_MS);
    return () => clearInterval(id);
  }, [note.key]);
  return (
    <li
      role="status"
      onMouseEnter={() => {
        hold.current = true;
      }}
      onMouseLeave={() => {
        hold.current = false;
      }}
      className="toast-in pointer-events-auto flex items-start gap-3 rounded-card border border-line bg-white px-3.5 py-2.5 shadow-dock"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-small font-semibold text-ink">{note.title}</p>
        <p className="text-small text-ink-soft">{note.text}</p>
      </div>
      <Link
        to={`/app/rooms/${note.room}`}
        onClick={() => dismissToast(note.key)}
        className="shrink-0 self-center rounded-button border border-line-strong px-2.5 py-1 text-label font-medium text-ink transition-colors duration-150 hover:bg-paper-shade"
      >
        {note.kind === "lockSoon" ? copy.notes.makeCall : copy.notes.open}
      </Link>
      <button
        type="button"
        aria-label={copy.notes.dismiss}
        onClick={() => dismissToast(note.key)}
        className="-mr-1 shrink-0 rounded-item p-0.5 text-mute-text transition-colors duration-150 hover:text-ink"
      >
        <X size={15} aria-hidden />
      </button>
    </li>
  );
}
