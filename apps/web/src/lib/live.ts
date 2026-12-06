import { post, room, roomForecaster, tick } from "@app/core/schemas";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import type { Post, Room, RoomForecaster, Tick } from "./api";

// The live layer (KONSEP §6, expert-engineer §5.2). The room page listens to the API's stream
// (/rooms/:id/stream: tick, post, resolve, score, a heartbeat every 15 s) and writes each event
// straight into the query cache, so the chart and feed change when the chain does instead of on
// the next poll. Polling stays as the fallback; the Live dot says honestly which one is running.

export type Connection = "live" | "polling" | "offline";

let state: Connection = "polling";
const listeners = new Set<() => void>();
function setConnection(next: Connection) {
  if (next === state) return;
  state = next;
  for (const fn of listeners) fn();
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const connection = () => state;
export function useConnection(): Connection {
  return useSyncExternalStore(subscribe, connection, () => "polling" as const);
}

/** No heartbeat for this long: the stream is dead even if the socket says otherwise. */
const STALE_MS = 35_000;
/** A hidden tab drops its stream after this long; polling covers it (browsers slow timers). */
const HIDDEN_CLOSE_MS = 60_000;
const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];

type Detail = { room: Room; posts: Post[]; ticks: Tick[]; forecasters: RoomForecaster[] };

/** Apply one stream event to the room's cached detail. Pure: exported for tests. */
export function applyEvent(d: Detail, type: string, data: unknown): Detail {
  if (type === "tick") {
    const t = tick.parse(data);
    if (d.ticks.some((x) => x.ts === t.ts)) return d;
    const ticks = [...d.ticks, t].sort((a, b) => a.ts - b.ts);
    const latest = ticks.at(-1) as Tick;
    return { ...d, ticks, room: { ...d.room, marketPriceBps: latest.mBps, marketPriceTs: latest.ts } };
  }
  if (type === "post") {
    const p = post.parse(data);
    if (d.posts.some((x) => x.tx === p.tx && x.index === p.index)) return d;
    return { ...d, posts: [...d.posts, p].sort((a, b) => a.ts - b.ts) };
  }
  if (type === "resolve") return { ...d, room: room.parse(data) };
  if (type === "score") return { ...d, forecasters: z.array(roomForecaster).parse(data) };
  return d;
}

function open(qc: QueryClient, address: string): () => void {
  let es: EventSource | null = null;
  let attempt = 0;
  let lastBeat = Date.now();
  let retry: ReturnType<typeof setTimeout> | null = null;
  let hiddenTimer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const write = (type: string) => (e: MessageEvent<string>) => {
    lastBeat = Date.now();
    try {
      const data: unknown = JSON.parse(e.data);
      qc.setQueryData<Detail>(["room", address], (d) => (d ? applyEvent(d, type, data) : d));
    } catch {
      // A body we cannot read: the next poll brings the truth.
    }
  };

  const close = () => {
    es?.close();
    es = null;
  };

  const connect = () => {
    if (stopped || es) return;
    es = new EventSource(`/api/rooms/${address}/stream`);
    es.onopen = () => {
      attempt = 0;
      lastBeat = Date.now();
      setConnection("live");
    };
    es.addEventListener("heartbeat", () => {
      lastBeat = Date.now();
      setConnection("live");
    });
    for (const type of ["tick", "post", "resolve", "score"]) es.addEventListener(type, write(type));
    es.onerror = () => {
      // Our own backoff, not the browser's fixed 3 s retry loop.
      close();
      setConnection(navigator.onLine ? "polling" : "offline");
      void qc.invalidateQueries({ queryKey: ["room", address] });
      schedule();
    };
  };

  const schedule = () => {
    if (stopped || retry) return;
    const wait = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? 30_000;
    attempt++;
    retry = setTimeout(() => {
      retry = null;
      connect();
    }, wait);
  };

  const watchdog = setInterval(() => {
    if (es && Date.now() - lastBeat > STALE_MS) {
      close();
      setConnection("polling");
      schedule();
    }
  }, 5_000);

  const onVisibility = () => {
    if (document.hidden) {
      hiddenTimer = setTimeout(() => {
        close();
        setConnection("polling");
      }, HIDDEN_CLOSE_MS);
    } else {
      if (hiddenTimer) clearTimeout(hiddenTimer);
      hiddenTimer = null;
      if (!es) {
        void qc.invalidateQueries({ queryKey: ["room", address] });
        connect();
      }
    }
  };
  const onOnline = () => setConnection(es ? "live" : "polling");
  const onOffline = () => setConnection("offline");
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  connect();

  return () => {
    stopped = true;
    close();
    clearInterval(watchdog);
    if (retry) clearTimeout(retry);
    if (hiddenTimer) clearTimeout(hiddenTimer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    setConnection(navigator.onLine ? "polling" : "offline");
  };
}

/** Keep a room's cached detail live while the page is open. */
export function useRoomStream(address: string | null) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!address || typeof EventSource === "undefined") return;
    return open(qc, address);
  }, [qc, address]);
}
