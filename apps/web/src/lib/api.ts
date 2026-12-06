// Reads from the Noyna API (docs/spec/api.md). Every body is parsed with the shared zod schema,
// so the UI only ever sees the shapes the API promises.
import { forecasterStats, post, room, roomForecaster, stats, tick } from "@app/core/schemas";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";

async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const res = await fetch(`/api${path}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return schema.parse(await res.json());
}

const rooms = z.object({ rooms: z.array(room), cursor: z.number().nullable() });
const scoreboard = z.object({ rows: z.array(forecasterStats) });

export function useOpenRooms() {
  return useQuery({
    queryKey: ["rooms", "open"],
    queryFn: () => get("/rooms?status=open&limit=100", rooms),
    refetchInterval: 30_000,
    select: (d) => d.rooms,
  });
}

export function useHouseScores() {
  return useQuery({
    queryKey: ["scoreboard", "house"],
    queryFn: () => get("/scoreboard?kind=house", scoreboard),
    refetchInterval: 60_000,
    select: (d) => d.rows,
  });
}

export function useStats() {
  return useQuery({ queryKey: ["stats"], queryFn: () => get("/stats", stats), refetchInterval: 60_000 });
}

const roomDetail = z.object({
  room,
  posts: z.array(post),
  ticks: z.array(tick),
  forecasters: z.array(roomForecaster),
});

export function useRoom(address: string) {
  return useQuery({
    queryKey: ["room", address],
    queryFn: () => get(`/rooms/${address}`, roomDetail),
    refetchInterval: 15_000,
  });
}

export type Room = z.infer<typeof room>;

/** Open and before its lock: a call can still be posted. */
export function isCallable(r: Room, now: number): boolean {
  return r.status === "open" && r.openTs <= now && r.lockTs > now;
}
export type Post = z.infer<typeof post>;
export type Tick = z.infer<typeof tick>;
export type RoomForecaster = z.infer<typeof roomForecaster>;
