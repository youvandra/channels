// Resolver: every 30 s, for each Closed room, read its World market on mainnet. Once World has
// resolved it, archive the account bytes and post `resolve` with World's YES payout, the
// mainnet slot of the read and the sha256 of those bytes. World closes a market account a minute
// or two after resolving it; if the account is already gone, the outcome comes from World's
// resolve transaction instead, and that transaction is what gets archived and hashed.
//   bun src/resolver.ts [--once] [--minutes N]
import { keeper as keeperCfg } from "@app/config/constants";
import { type RoomAccount, RoomStatus } from "@app/sdk";
import { readWorldResolution } from "@app/venues";
import type { PublicKey } from "@solana/web3.js";
import { archiveResolveTx, archiveSnapshot } from "./archive";
import { clientFor, send } from "./chain";
import { env, loadKey, mainnet } from "./env";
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
    if (gone.has(worldMarket)) return;
    const r = await retried(() => readWorldResolution(env.MAINNET_RPC, worldMarket));
    if (!r) {
      // No account and no resolve event: only an admin void (after close + void_after_s) ends it.
      log(`no World market ${worldMarket} and no resolve event for ${room.toBase58()}: needs an admin void`);
      gone.add(worldMarket);
      return;
    }
    if (r.payoutBps > 10_000) throw new Error(`${worldMarket} payout ${r.payoutBps} bps is out of range`);
    const snap = archiveResolveTx(room.toBase58(), r);
    const ix = await client.resolve(signer.publicKey, room, r.payoutBps, BigInt(r.slot), snap.hash);
    const sig = await send(client, [ix], signer);
    log(`resolve ${room.toBase58()} y=${r.payoutBps} slot=${r.slot} from tx ${r.signature} ${sig}`);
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
