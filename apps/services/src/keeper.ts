// Keeper (D5): every 60 s, for each open room before its lock, read the reference price,
// archive the raw quote, and post `update_price` with the archive's sha256.
//   bun src/keeper.ts [--once] [--minutes N]
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { keeper as keeperCfg } from "@app/config/constants";
import { RoomStatus } from "@app/sdk";
import { PublicKey } from "@solana/web3.js";
import { archiveQuote } from "./archive";
import { clientFor, send } from "./chain";
import { env, loadKey } from "./env";
import { quote } from "./quote";
import { due, type RoomEntry, readRegistry, upsert, writeRegistry } from "./registry";

const { values } = parseArgs({
  options: { once: { type: "boolean", default: false }, minutes: { type: "string" } },
});

const signer = loadKey("keeper");
const client = clientFor(signer);
const PAUSE_FILE = join(env.DATA_DIR, "keeper.paused");
const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);

async function tickRoom(entry: RoomEntry, nowS: number): Promise<void> {
  const room = new PublicKey(entry.room);
  const onChain = await client.fetchRoom(room);
  if (onChain.status !== RoomStatus.Open) return;
  const q = await quote(entry.source, nowS);
  if (!q) {
    log(`skip ${entry.title}: no two-sided price`);
    return;
  }
  if (q.openPrice !== undefined && entry.source.type === "spot" && entry.source.openPrice === undefined) {
    writeRegistry(upsert(readRegistry(), { ...entry, source: { ...entry.source, openPrice: q.openPrice } }));
  }
  const archived = archiveQuote({
    room: entry.room,
    ts: nowS,
    mBps: q.mBps,
    source: q.label,
    reads: q.reads.map((r) => ({ url: r.url, status: r.status, fetchedAt: r.fetchedAt, body: r.body })),
  });
  const ix = await client.updatePrice(signer.publicKey, room, q.mBps, archived.hash);
  const sig = await send(client, [ix], signer);
  log(`tick ${entry.title} m=${q.mBps} (was ${onChain.lastM}) ${sig}`);
}

async function round(): Promise<void> {
  if (existsSync(PAUSE_FILE)) {
    log("paused");
    return;
  }
  const nowS = Math.floor(Date.now() / 1000);
  for (const entry of due(readRegistry(), nowS)) {
    // One room failing never stops the others.
    await tickRoom(entry, nowS).catch((e: unknown) => log(`error ${entry.title}: ${String(e)}`));
  }
}

const stopAt = values.minutes ? Date.now() + Number(values.minutes) * 60_000 : Number.POSITIVE_INFINITY;
log(`keeper ${signer.publicKey.toBase58()} every ${keeperCfg.tickEveryS}s`);
for (;;) {
  const started = Date.now();
  await round();
  if (values.once || Date.now() >= stopAt) break;
  const wait = keeperCfg.tickEveryS * 1000 - (Date.now() - started);
  await new Promise((r) => setTimeout(r, Math.max(1_000, wait)));
}
