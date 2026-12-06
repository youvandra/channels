import { useEffect, useRef, useState } from "react";

/** How long something that just arrived stays marked as new. */
const FRESH_MS = 4000;

/**
 * Keys that appeared since the last render, for FRESH_MS. The first set is never "new": only
 * what arrives while the page is open gets marked (a new call in the feed and on the chart).
 */
export function useFresh(keys: string[]): Set<string> {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const joined = keys.join("|");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `joined` stands for `keys`
  useEffect(() => {
    const now = new Set(keys);
    const before = seen.current;
    seen.current = now;
    if (!before) return;
    const added = [...now].filter((k) => !before.has(k));
    if (!added.length) return;
    setFresh(new Set(added));
    const id = setTimeout(() => setFresh(new Set()), FRESH_MS);
    return () => clearTimeout(id);
  }, [joined]);
  return fresh;
}
