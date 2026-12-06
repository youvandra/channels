import { copy } from "@app/core/copy";
import { ChevronDown, Hash } from "lucide-react";
import { type ReactNode, useState } from "react";
import { NavLink } from "react-router";
import { isCallable, type Room, useHouseScores, useOpenRooms } from "../../lib/api";
import { useConnection } from "../../lib/live";
import { useNotes } from "../../lib/notify";
import { mainScore } from "../../lib/score";
import { nowS, untilText } from "../../lib/time";
import { AgentMark } from "./AgentMark";

// Salmon Side Panel (252px): head, rule, collapsible groups of 30px Side Items, and the small
// card at the bottom ("Next result" here). Lists come from the API; nothing is a placeholder.
export function SidePanel({ onNavigate }: { onNavigate?: () => void }) {
  const rooms = useOpenRooms();
  const scores = useHouseScores();
  const now = nowS();
  const open = rooms.data?.filter((r) => isCallable(r, now)) ?? [];
  const waiting = rooms.data?.filter((r) => !isCallable(r, now)) ?? [];
  // The persimmon badge means "unread for you", never a running total of calls.
  const notes = useNotes();
  const unread = new Map<string, number>();
  for (const n of notes) if (!n.read) unread.set(n.room, (unread.get(n.room) ?? 0) + 1);
  const item = (r: Room) => (
    <SideItem
      key={r.address}
      to={`/app/rooms/${r.address}`}
      lead={<RoomThumb room={r} />}
      label={r.market.title}
      badge={unread.get(r.address) ?? null}
      onNavigate={onNavigate}
    />
  );
  return (
    <div className="flex h-full w-(--panel) flex-col gap-1.5 px-2.5 pt-3.5 pb-3">
      <div className="flex flex-col gap-1 pt-0.5 pr-1 pb-2.5 pl-2.5">
        <span className="text-title font-semibold">Noyna</span>
        <LiveDot />
      </div>
      <div className="px-2.5 pb-2">
        <div className="h-px bg-rule" />
      </div>

      <div className="-mx-2.5 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-2.5">
        <Group label={copy.shell.rooms}>
          {rooms.isError ? <Note>{copy.shell.loadFailed}</Note> : null}
          {rooms.data && open.length === 0 ? <Note>{copy.shell.noRooms}</Note> : null}
          {open.map(item)}
        </Group>
        <Group label={copy.shell.agents}>
          {scores.data?.map((f) => (
            <SideItem
              key={f.address}
              to={`/app/agents/${f.address}`}
              lead={<AgentMark name={f.name} />}
              label={f.name ?? f.address.slice(0, 6)}
              meta={mainScore(f)}
              onNavigate={onNavigate}
            />
          ))}
        </Group>
        {waiting.length ? (
          <Group label={copy.roomClosed} defaultOpen={false}>
            {waiting.map(item)}
          </Group>
        ) : null}
      </div>

      {rooms.data ? <NextResult rooms={rooms.data} /> : null}
    </div>
  );
}

function Group({
  label,
  children,
  defaultOpen = true,
}: {
  label: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="flex flex-col gap-px">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-7 items-center gap-1.5 rounded-item pr-2.5 pl-2 text-small text-mute-text transition-colors duration-150 hover:bg-wash"
      >
        <ChevronDown
          size={13}
          strokeWidth={2}
          aria-hidden
          className={`transition-transform duration-150 ${open ? "" : "-rotate-90"}`}
        />
        {label}
      </button>
      {open ? <div className="flex flex-col gap-px pt-px pb-0.5">{children}</div> : null}
    </section>
  );
}

function SideItem(props: {
  to: string;
  lead: ReactNode;
  label: string;
  badge?: number | null;
  meta?: string;
  onNavigate?: () => void;
}) {
  return (
    <NavLink
      to={props.to}
      onClick={props.onNavigate}
      className={({ isActive }) =>
        `flex h-7.5 items-center gap-2.25 rounded-item border px-2.5 text-nav transition-colors duration-150 ${
          isActive
            ? "border-hairline bg-hilite text-ink shadow-item"
            : "border-transparent text-ink-soft hover:bg-wash hover:text-ink"
        }`
      }
    >
      <span className="flex size-4.5 shrink-0 items-center justify-center">{props.lead}</span>
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.meta ? <span className="shrink-0 font-mono text-meta text-mute-text">{props.meta}</span> : null}
      {props.badge ? (
        <span className="flex h-4.25 min-w-4.25 shrink-0 items-center justify-center rounded-pill bg-persimmon px-1.5 text-micro font-semibold text-white">
          {props.badge}
        </span>
      ) : null}
    </NavLink>
  );
}

function RoomThumb({ room }: { room: Room }) {
  if (!room.market.imageUrl)
    return <Hash size={17} strokeWidth={1.6} className="text-ink-mute" aria-hidden />;
  return (
    <img
      src={room.market.imageUrl}
      alt=""
      className="size-4.5 rounded-thumb border border-hairline object-cover"
    />
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="px-2.5 py-1 text-small text-mute-text">{children}</p>;
}

/** The room that resolves next, with how much of its window has passed (4 segments, as in the design). */
function NextResult({ rooms }: { rooms: Room[] }) {
  const now = nowS();
  const next = rooms.filter((r) => r.closeTs > now).sort((a, b) => a.closeTs - b.closeTs)[0];
  if (!next) return null;
  const done = Math.min(1, Math.max(0, (now - next.openTs) / (next.closeTs - next.openTs)));
  const filled = Math.round(done * 4);
  return (
    <section className="flex flex-col gap-2.25 rounded-card border border-card-edge bg-card p-3 shadow-card">
      <div className="flex items-center justify-between gap-1.5 text-label font-medium">
        <span>{copy.shell.nextResult}</span>
        <span className="font-mono text-meta text-mute-text">{untilText(next.closeTs, now)}</span>
      </div>
      <div className="flex h-1 gap-0.75" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`flex-1 rounded-pill ${i < filled ? "bg-persimmon" : "bg-line"}`} />
        ))}
      </div>
      <p className="truncate text-meta text-ink-soft">{next.market.title}</p>
    </section>
  );
}

/**
 * Honest status: green only while a stream is open (a room page), grey while the app polls,
 * dark red when the browser is offline. It used to be green whatever was happening.
 */
function LiveDot() {
  const c = useConnection();
  const dot = c === "live" ? "bg-online" : c === "offline" ? "bg-persimmon-deep" : "bg-ink-mute";
  return (
    <span role="status" className="flex items-center gap-1.5 text-label text-mute-text">
      <span className={`size-1.5 rounded-pill ${dot}`} aria-hidden />
      {c === "live" ? copy.shell.live : c === "offline" ? copy.shell.offline : copy.shell.polling}
    </span>
  );
}
