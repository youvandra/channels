// Every quote the keeper posts is archived byte for byte; its sha256 is the tick's source_hash
// and the file name, so `verify` finds and re-checks each tick from the chain alone.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "./env";

export type ArchivedQuote = {
  room: string;
  ts: number;
  mBps: number;
  source: string;
  reads: { url: string; status: number; fetchedAt: number; body: string }[];
};

/** Canonical bytes: keys in a fixed order, no whitespace. */
export function quoteBytes(q: ArchivedQuote): Buffer {
  const ordered = {
    room: q.room,
    ts: q.ts,
    mBps: q.mBps,
    source: q.source,
    reads: q.reads.map((r) => ({ url: r.url, status: r.status, fetchedAt: r.fetchedAt, body: r.body })),
  };
  return Buffer.from(JSON.stringify(ordered));
}

export function sha256(bytes: Uint8Array): Buffer {
  return createHash("sha256").update(bytes).digest();
}

/**
 * Writes `archive/<room>/<sha256>.json` and returns the hash. Content-addressed, so the tick's
 * on-chain `source_hash` names its file directly (chain time and keeper time differ by seconds).
 */
export function archiveQuote(q: ArchivedQuote, dir = env.DATA_DIR): { path: string; hash: Buffer } {
  const folder = join(dir, "archive", q.room);
  mkdirSync(folder, { recursive: true });
  const bytes = quoteBytes(q);
  const hash = sha256(bytes);
  const path = join(folder, `${hash.toString("hex")}.json`);
  writeFileSync(path, bytes);
  return { path, hash };
}

export function archivePath(room: string, sourceHash: Uint8Array, dir = env.DATA_DIR): string {
  return join(dir, "archive", room, `${Buffer.from(sourceHash).toString("hex")}.json`);
}

export type WorldSnapshot = { worldMarket: string; slot: number; data: Uint8Array };

/**
 * The World market account the resolver read, saved as `archive/<room>/<sha256>.bin` where the
 * hash is over the raw account bytes: it is the room's on-chain `snapshot_hash`, and anyone can
 * re-check it against mainnet history at `slot`.
 */
export function archiveSnapshot(
  room: string,
  s: WorldSnapshot,
  dir = env.DATA_DIR,
): { path: string; hash: Buffer } {
  const folder = join(dir, "archive", room);
  mkdirSync(folder, { recursive: true });
  const hash = sha256(s.data);
  const path = join(folder, `${hash.toString("hex")}.bin`);
  writeFileSync(path, s.data);
  writeFileSync(
    join(folder, `${hash.toString("hex")}.meta.json`),
    `${JSON.stringify({ worldMarket: s.worldMarket, slot: s.slot })}\n`,
  );
  return { path, hash };
}

export type ResolveTx = { worldMarket: string; signature: string; slot: number; body: string };

/**
 * When World already closed the market account, the resolver reads the outcome from World's
 * resolve transaction instead. That getTransaction response is saved as
 * `archive/<room>/<sha256>.json`; its hash is the room's `snapshot_hash`, and the meta file names
 * the signature so anyone can fetch the same transaction from mainnet.
 */
export function archiveResolveTx(
  room: string,
  t: ResolveTx,
  dir = env.DATA_DIR,
): { path: string; hash: Buffer } {
  const folder = join(dir, "archive", room);
  mkdirSync(folder, { recursive: true });
  const bytes = Buffer.from(t.body);
  const hash = sha256(bytes);
  const path = join(folder, `${hash.toString("hex")}.json`);
  writeFileSync(path, bytes);
  writeFileSync(
    join(folder, `${hash.toString("hex")}.meta.json`),
    `${JSON.stringify({ worldMarket: t.worldMarket, slot: t.slot, signature: t.signature, source: "resolve-tx" })}\n`,
  );
  return { path, hash };
}
