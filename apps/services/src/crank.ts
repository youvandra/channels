// Crank: every 30 s, walk every room on chain and take its next steps (see lifecycle.ts).
// Every instruction here is permissionless; the keeper key only pays the fees.
//   bun src/crank.ts [--once] [--minutes N]
import { keeper as keeperCfg } from "@app/config/constants";
import { type RoomAccount, RoomStatus } from "@app/sdk";
import { PublicKey } from "@solana/web3.js";
import { clientFor, send } from "./chain";
import { loadKey } from "./env";
import { type CallState, plan, type Step } from "./lifecycle";
import { guarded, log, retried, runLoop } from "./loop";

const payer = loadKey("keeper");
const client = clientFor(payer);

async function instruction(room: PublicKey, roomPayer: PublicKey, step: Step) {
  switch (step.kind) {
    case "finalize":
      return client.finalizeRoom(room);
    case "score":
      return client.scoreAt(room, new PublicKey(step.call.forecaster), new PublicKey(step.call.key));
    case "closeCall":
      return client.closeForecasterRoomAt(room, new PublicKey(step.call.key), new PublicKey(step.call.payer));
    case "closeRoom":
      return client.closeRoom(room, roomPayer);
  }
}

async function crankRoom(room: PublicKey, r: RoomAccount, nowS: number): Promise<void> {
  const settled = r.status === RoomStatus.Resolved || r.status === RoomStatus.Void;
  const listed = settled ? await retried(() => client.listForecasterRooms(room)) : [];
  const calls: CallState[] = listed.map((c) => ({
    key: c.publicKey.toBase58(),
    forecaster: c.account.forecaster.toBase58(),
    scored: c.account.scored,
    payer: c.account.payer.toBase58(),
  }));
  const steps = plan(
    { status: r.status, lockTs: r.lockTs.toNumber(), forecasters: r.forecasters, scored: r.scored },
    calls,
    nowS,
  );
  // In order: a later step needs the earlier ones landed (score before close, calls before room).
  for (const step of steps) {
    const sig = await send(client, [await instruction(room, r.payer, step)], payer);
    log(`${step.kind} ${room.toBase58()}${"call" in step ? ` call ${step.call.key}` : ""} ${sig}`);
  }
}

async function round(): Promise<void> {
  const nowS = Math.floor(Date.now() / 1000);
  for (const { publicKey, account } of await retried(() => client.listRooms())) {
    await guarded(publicKey.toBase58(), () => crankRoom(publicKey, account, nowS));
  }
}

log(`crank ${payer.publicKey.toBase58()} every ${keeperCfg.crankEveryS}s`);
await runLoop("crank", keeperCfg.crankEveryS, round);
