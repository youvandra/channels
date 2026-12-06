import { useSyncExternalStore } from "react";

// Layout choices per device (KONSEP §3.4): the room's right panel open or closed. Kept in
// localStorage, synced across tabs, versioned so a future shape can drop old data safely.
const KEY = "noyna.layout.v1";
type Layout = { aside: boolean };
const fallback: Layout = { aside: true };

let cache: Layout | null = null;
const listeners = new Set<() => void>();

function read(): Layout {
  if (cache) return cache;
  try {
    cache = { ...fallback, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Layout>) };
  } catch {
    cache = fallback;
  }
  return cache;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    cache = null;
    fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function setLayout(patch: Partial<Layout>) {
  cache = { ...read(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(cache));
  for (const fn of listeners) fn();
}

export function useLayout(): Layout {
  return useSyncExternalStore(subscribe, read, () => fallback);
}

/** True while the user is typing: single-key shortcuts stay out of the way. */
export function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}
