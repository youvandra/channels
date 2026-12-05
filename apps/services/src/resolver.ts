// Resolver: every 30 s, for each Closed room, read its World market on mainnet. Once World has
// resolved it, archive the account bytes and post `resolve` with World's YES payout, the
// mainnet slot of the read and the sha256 of those bytes.
//   bun src/resolver.ts [--once] [--minutes N]
import { keeper as keeperCfg } from "@app/config/constants";
import { type RoomAccount, RoomStatus } from "@app/sdk";
import type { PublicKey } from "@solana/web3.js";
import { archiveSnapshot } from "./archive";
import { clientFor, send } from "./chain";
import { loadKey, mainnet } from "./env";
import { outcomeOf } from "./lifecycle";
import { guarded, log, retried, runLoop } from "./loop";

const signer = loadKey("resolver");
const client = clientFor(signer);
const conn = mainnet();
const gone = new Set<string>();

async function resolveRoom(room: PublicKey, r: RoomAccount): Promise<void> {
  const worldMarket = r.worldMarket.toBase58();
  const { context, value } = await retried(() => conn.getAccountInfoAndContext(r.worldMarket));
  if (!value) {
    // Nothing to resolve from: only an admin void (after close + void_after_s) ends this room.
    if (!gone.has(worldMarket))
      log(`no World market ${worldMarket} for ${room.toBase58()}: needs an admin void`);
    gone.add(worldMarket);
    return;
  }
  const outcome = outcomeOf(value.data, worldMarket);
  if (outcome === null) return;
  const snap = archiveSnapshot(room.toBase58(), { worldMarket, slot: context.slot, data: value.data });
  const ix = await client.resolve(signer.publicKey, room, outcome, BigInt(context.slot), snap.hash);
  const sig = await send(client, [ix], signer);
  log(`resolve ${room.toBase58()} y=${outcome} slot=${context.slot} ${sig}`);
}

async function round(): Promise<void> {
  for (const { publicKey, account } of await retried(() => client.listRooms())) {
    if (account.status !== RoomStatus.Closed) continue;
    await guarded(publicKey.toBase58(), () => resolveRoom(publicKey, account));
  }
}

log(`resolver ${signer.publicKey.toBase58()} every ${keeperCfg.resolverPollS}s`);
await runLoop("resolver", keeperCfg.resolverPollS, round);
