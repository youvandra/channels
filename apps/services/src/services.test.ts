import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type ArchivedQuote, archivePath, archiveQuote, quoteBytes, sha256 } from "./archive";
import { clampM, quote } from "./quote";
import { due, type RoomEntry, readRegistry, upsert, writeRegistry } from "./registry";

const entry = (room: string, lockTs: number): RoomEntry => ({
  room,
  worldMarket: "W",
  title: room,
  kind: 0,
  openTs: 0,
  lockTs,
  closeTs: lockTs + 900,
  source: { type: "spot", asset: "BTC", windowStartS: 1_000, windowEndS: 4_600 },
  createdAt: 0,
});

describe("registry", () => {
  it("round-trips and replaces by room", () => {
    const path = join(mkdtempSync(join(tmpdir(), "reg-")), "rooms.json");
    expect(readRegistry(path)).toEqual([]);
    let rooms = upsert([], entry("a", 100));
    rooms = upsert(rooms, entry("b", 200));
    rooms = upsert(rooms, { ...entry("a", 100), title: "renamed" });
    writeRegistry(rooms, path);
    const back = readRegistry(path);
    expect(back.map((r) => r.room).sort()).toEqual(["a", "b"]);
    expect(back.find((r) => r.room === "a")?.title).toBe("renamed");
  });

  it("ticks only rooms before their lock", () => {
    expect(due([entry("a", 100), entry("b", 200)], 100).map((r) => r.room)).toEqual(["b"]);
  });
});

describe("quote archive", () => {
  const q: ArchivedQuote = {
    room: "R",
    ts: 1_765_000_000,
    mBps: 5_123,
    source: "kalshi:T",
    reads: [{ url: "u", status: 200, fetchedAt: 1, body: '{"a":1}' }],
  };

  it("hashes the exact bytes it writes", () => {
    const dir = mkdtempSync(join(tmpdir(), "arc-"));
    const { path, hash } = archiveQuote(q, dir);
    expect(path).toBe(archivePath("R", hash, dir));
    expect(sha256(readFileSync(path)).equals(hash)).toBe(true);
  });

  it("serializes in a fixed key order", () => {
    const shuffled = { reads: q.reads, source: q.source, mBps: q.mBps, ts: q.ts, room: q.room };
    expect(quoteBytes(shuffled).equals(quoteBytes(q))).toBe(true);
    expect(quoteBytes(q).toString()).toMatch(/^\{"room":"R","ts":1765000000,"mBps":5123,/);
  });
});

describe("quote", () => {
  it("clamps to the program's price range", () => {
    expect(clampM(0)).toBe(1);
    expect(clampM(10_000)).toBe(9_999);
    expect(clampM(4_321.4)).toBe(4_321);
  });

  it("holds 50% before an Up window opens, without reading anything", async () => {
    const q = await quote({ type: "spot", asset: "BTC", windowStartS: 2_000, windowEndS: 5_600 }, 1_000);
    expect(q).toEqual({ mBps: 5_000, label: "spot:BTC:before-window", reads: [] });
  });
});
