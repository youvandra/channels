// Where each room's price comes from. The chain holds the room; this file holds its source,
// written when the room is created (RoomCreated.source_ref carries the same reference).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { env } from "./env";

const source = z.discriminatedUnion("type", [
  z.object({ type: z.literal("kalshi"), ticker: z.string() }),
  z.object({
    type: z.literal("spot"),
    asset: z.enum(["BTC", "ETH", "SOL", "HYPE", "XRP"]),
    windowStartS: z.number().int(),
    windowEndS: z.number().int(),
    /** Opening price of the window, recorded once the window starts. */
    openPrice: z.number().positive().optional(),
  }),
]);

export const entrySchema = z.object({
  room: z.string(),
  worldMarket: z.string(),
  title: z.string(),
  kind: z.union([z.literal(0), z.literal(1)]),
  openTs: z.number().int(),
  lockTs: z.number().int(),
  closeTs: z.number().int(),
  source,
  createdAt: z.number().int(),
});
export type RoomEntry = z.infer<typeof entrySchema>;
export type RoomSource = RoomEntry["source"];

const fileSchema = z.object({ rooms: z.array(entrySchema) });

export function registryPath(dir = env.DATA_DIR): string {
  return join(dir, "rooms.json");
}

export function readRegistry(path = registryPath()): RoomEntry[] {
  if (!existsSync(path)) return [];
  return fileSchema.parse(JSON.parse(readFileSync(path, "utf8"))).rooms;
}

/** Atomic write: a crash never leaves half a file. */
export function writeRegistry(rooms: RoomEntry[], path = registryPath()): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ rooms }, null, 2)}\n`);
  renameSync(tmp, path);
}

export function upsert(rooms: RoomEntry[], entry: RoomEntry): RoomEntry[] {
  return [...rooms.filter((r) => r.room !== entry.room), entry];
}

/** Rooms that still take ticks: before the lock. The keeper also checks the on-chain status. */
export function due(entries: RoomEntry[], nowS: number): RoomEntry[] {
  return entries.filter((e) => nowS < e.lockTs);
}
