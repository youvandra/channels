import { copy } from "@app/core/copy";
import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { PanelButton } from "../../components/shell/AppShell";
import { ChannelBar } from "../../components/shell/ChannelBar";
import { markRead, type Note, useNotes } from "../../lib/notify";
import { clock, nowS } from "../../lib/time";

// The Activity inbox: what happened in rooms you follow, newest first, kept for 7 days.
// Notes unread on arrival keep a persimmon dot for the visit.

export function ActivityView() {
  const notes = useNotes();
  // Visiting reads everything, but what was unread on arrival keeps its dot while you look.
  const [fresh] = useState(() => new Set(notes.filter((n) => !n.read).map((n) => n.key)));
  useEffect(() => {
    if (notes.some((n) => !n.read)) markRead();
  }, [notes]);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const cut = Math.floor(start.getTime() / 1000);
  const groups = [
    { label: copy.notes.today, notes: notes.filter((n) => n.ts >= cut) },
    { label: copy.notes.earlier, notes: notes.filter((n) => n.ts < cut) },
  ].filter((g) => g.notes.length);
  return (
    <>
      <ChannelBar
        menu={<PanelButton />}
        lead={<Bell size={20} strokeWidth={1.6} className="text-ink-mute" aria-hidden />}
        title={copy.notes.activity}
      />
      <div className="max-w-180 px-9 pt-6 pb-16 max-sm:px-3">
        {groups.length === 0 ? (
          <p className="py-10 text-body text-mute-text">{copy.notes.empty}</p>
        ) : (
          groups.map((g) => (
            <section key={g.label} className="mb-6">
              <h2 className="mb-1 px-3 text-label font-semibold text-mute-text">{g.label}</h2>
              <ul>
                {g.notes.map((n) => (
                  <Row key={n.key} note={n} unread={fresh.has(n.key)} />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </>
  );
}

function Row({ note, unread }: { note: Note; unread: boolean }) {
  return (
    <li>
      <Link
        to={`/app/rooms/${note.room}`}
        className="flex items-start gap-3 rounded-item px-3 py-2.5 transition-colors duration-150 hover:bg-paper-shade"
      >
        <span
          className={`mt-2 size-1.5 shrink-0 rounded-pill ${unread ? "bg-persimmon" : "bg-transparent"}`}
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-small font-semibold text-ink">{note.title}</span>
          <span className="block text-small text-ink-soft">{note.text}</span>
        </span>
        <time className="shrink-0 pt-0.5 text-label text-mute-text tabular-nums">
          {clock(note.ts, nowS())}
        </time>
      </Link>
    </li>
  );
}
