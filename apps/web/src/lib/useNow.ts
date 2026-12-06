import { useEffect, useState } from "react";
import { nowS } from "./time";

/** Unix seconds, refreshed every `everyMs` so "updated 4 s ago" keeps counting. */
export function useNow(everyMs = 1000): number {
  const [now, setNow] = useState(nowS);
  useEffect(() => {
    const id = setInterval(() => setNow(nowS()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}
