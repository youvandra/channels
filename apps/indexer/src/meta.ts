// What a room shows besides chain data: title from the services' registry, World event ticker
// and category from the price source, image from World's token metadata.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Kalshi spread/total contract -> the World event page, which uses the GAME series:
 *  KXNHLSPREAD-26DEC05DETBOS-DET3 -> KXNHLGAME-26DEC05DETBOS (notes: SP4). */
export function worldEventTicker(sourceRef: string): string | null {
  const m = sourceRef.match(/^KX([A-Z]+?)(SPREAD|TOTAL|GAME)-([A-Z0-9]+)/);
  return m ? `KX${m[1]}GAME-${m[3]}` : null;
}

/** "NHL" for a Kalshi league contract, "Crypto" for a spot (Up) room. */
export function category(sourceRef: string): string {
  if (sourceRef.startsWith("spot:")) return "Crypto";
  return sourceRef.match(/^KX([A-Z]+?)(SPREAD|TOTAL|GAME)-/)?.[1] ?? "Other";
}

type RegistryRoom = { room: string; title: string };

/** Room titles the rollover wrote; missing file = no titles. */
export function readTitles(dataDir: string): Map<string, string> {
  const path = join(dataDir, "rooms.json");
  if (!existsSync(path)) return new Map();
  const { rooms } = JSON.parse(readFileSync(path, "utf8")) as { rooms: RegistryRoom[] };
  return new Map(rooms.map((r) => [r.room, r.title]));
}

/** The archived file behind a hash: archive/<room>/<sha256>.<ext>, or null. */
export function archived(dataDir: string, room: string, hash: string, ext: "json" | "bin"): Buffer | null {
  const path = join(dataDir, "archive", room, `${hash}.${ext}`);
  return existsSync(path) ? readFileSync(path) : null;
}
