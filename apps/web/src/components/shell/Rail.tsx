import { copy } from "@app/core/copy";
import { Bell, BookOpen, ChartNoAxesColumn, House, type LucideIcon } from "lucide-react";
import { NavLink } from "react-router";
import { useNotes } from "../../lib/notify";

// Salmon Rail: 56px column, 38px tiles (radius 11). The active tile is a white card with the
// tile shadow; hover lightens the tile. Labels are 11px Ink Soft.
const items: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
  { to: "/app", label: copy.shell.rooms, icon: House, end: true },
  { to: "/app/scores", label: copy.shell.scores, icon: ChartNoAxesColumn },
  { to: "/app/activity", label: copy.notes.activity, icon: Bell },
  { to: "/app/method", label: copy.shell.method, icon: BookOpen },
];

/** Unread notes: a persimmon count on the Activity item, nothing at zero. */
function useUnread() {
  return useNotes().filter((n) => !n.read).length;
}

function Badge({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="absolute -top-1 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-pill bg-persimmon px-1 text-micro font-semibold text-white tabular-nums">
      <span className="sr-only">, </span>
      {n > 9 ? "9+" : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}

export function Rail() {
  const unread = useUnread();
  return (
    <nav
      aria-label="Main"
      className="flex w-(--rail) shrink-0 flex-col items-center gap-3 pt-3.5 pb-3 max-md:hidden"
    >
      <NavLink
        to="/"
        aria-label="Noyna home"
        className="mb-2 flex size-10 items-center justify-center rounded-tile bg-ink font-serif text-title text-paper italic"
      >
        n
      </NavLink>
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className="group flex w-(--rail) flex-col items-center gap-1">
          {({ isActive }) => (
            <>
              <span
                className={`relative flex size-9.5 items-center justify-center rounded-tile transition-colors duration-150 ${
                  isActive ? "bg-white text-ink shadow-tile" : "text-ink-soft group-hover:bg-tile-hover"
                }`}
              >
                <Icon size={22} strokeWidth={1.5} aria-hidden />
                {Icon === Bell ? <Badge n={unread} /> : null}
              </span>
              <span className={`text-micro font-medium ${isActive ? "text-ink" : "text-ink-soft"}`}>
                {label}
              </span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * Phones (< 768 px) get the same places as a bottom tab bar instead of the rail, which
 * took 56 of 375 px. One navigation system per screen size (KONSEP §3.4), in thumb reach.
 */
export function TabBar() {
  const unread = useUnread();
  return (
    <nav
      aria-label="Main"
      className="flex shrink-0 border-t border-line bg-paper pb-(--safe-bottom) md:hidden"
    >
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `flex h-(--tabbar) flex-1 flex-col items-center justify-center gap-0.5 text-micro font-medium transition-colors duration-150 ${
              isActive ? "text-ink" : "text-ink-soft"
            }`
          }
        >
          {({ isActive }) => (
            <>
              <span className="relative">
                <Icon size={21} strokeWidth={isActive ? 2 : 1.5} aria-hidden />
                {Icon === Bell ? <Badge n={unread} /> : null}
              </span>
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
