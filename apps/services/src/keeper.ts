// Keeper (D5): every 60 s, for each open room before its lock, read the reference price,
// archive the raw quote, and post `update_price` with the archive's sha256.
//   bun src/keeper.ts [--once] [--minutes N]
import { keeper as keeperCfg } from "@app/config/constants";
import { RoomStatus } from "@app/sdk";
import { PublicKey } from "@solana/web3.js";
import { archiveQuote } from "./archive";
import { clientFor, send } from "./chain";
import { loadKey } from "./env";
import { guarded, log, runLoop } from "./loop";
import { quote } from "./quote";
import { due, type RoomEntry, readRegistry, upsert, writeRegistry } from "./registry";

const signer = loadKey("keeper");
const client = clientFor(signer);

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
  const nowS = Math.floor(Date.now() / 1000);
  for (const entry of due(readRegistry(), nowS)) await guarded(entry.title, () => tickRoom(entry, nowS));
}

log(`keeper ${signer.publicKey.toBase58()} every ${keeperCfg.tickEveryS}s`);
await runLoop("keeper", keeperCfg.tickEveryS, round);
