// Opening rooms on devnet for World markets found by discovery, and recording each room's
// source. The open-rooms CLI and the hourly rollover both run `openRooms`.
import { keeper } from "@app/config/constants";
import type { ChannelsClient } from "@app/sdk";
import type { Keypair } from "@solana/web3.js";
import { type Connection, PublicKey } from "@solana/web3.js";
import { send } from "./chain";
import { type Candidate, type Discovery, mainCandidate, pickWorldMarket } from "./discover";
import { type RoomEntry, readRegistry, upsert, writeRegistry } from "./registry";

const DAY_S = 86_400;

/** The control asset for a window: rotates through `controlAssets` by the window's UTC hour. */
export function rotationAsset(openTs: number): string {
  const hour = Math.floor(openTs / 3600);
  return keeper.controlAssets[hour % keeper.controlAssets.length] as string;
}

/**
 * Rollover's control pick: windows opening within `controlLeadMaxS`, one per hour (the rotated
 * asset). A window already open counts too, while create_room still takes it.
 */
export function rolloverControl(candidates: Candidate[], nowS: number): Candidate[] {
  return candidates.filter(
    (c) =>
      c.source.type === "spot" &&
      c.source.asset === rotationAsset(c.openTs) &&
      c.openTs - nowS <= keeper.controlLeadMaxS,
  );
}

/** Main rooms still allowed today: `roomsMainPerDay` over a rolling 24 h, at most `mainPerRollover` at once. */
export function mainBudget(registry: RoomEntry[], nowS: number): number {
  const today = registry.filter((e) => e.kind === 1 && e.createdAt > nowS - DAY_S).length;
  return Math.max(0, Math.min(keeper.mainPerRollover, keeper.roomsMainPerDay - today));
}

export type OpenOptions = {
  client: ChannelsClient;
  keeperKey: Keypair;
  mainnet: Connection;
  found: Discovery;
  control: Candidate[];
  wantControl: number;
  wantMain: number;
  nowMs: number;
  dryRun: boolean;
  log: (msg: string) => void;
};

/** Creates the rooms that do not exist yet and returns how many it picked. */
export async function openRooms(o: OpenOptions): Promise<number> {
  const { client, keeperKey, mainnet: conn, nowMs } = o;
  const exists = async (worldMarket: string) =>
    (await client.program.provider.connection.getAccountInfo(client.room(new PublicKey(worldMarket)))) !==
    null;

  const picked: Candidate[] = [];
  for (const c of o.control) {
    if (picked.length >= o.wantControl) break;
    if (!(await exists(c.worldMarket))) picked.push(c);
  }
  let mains = 0;
  for (const g of o.found.main) {
    if (mains >= o.wantMain) break;
    // Lock is ≥ 15 min before close and T must be ≥ 10 min: skip games ending within 30 min.
    if (g.endMs - nowMs < 30 * 60_000) continue;
    const world = await pickWorldMarket(conn, g);
    if (!world || (await exists(world))) continue;
    picked.push(mainCandidate(g, world, nowMs));
    mains++;
  }

  for (const c of picked) {
    const worldMarket = new PublicKey(c.worldMarket);
    const room = client.room(worldMarket);
    o.log(`${c.title} world ${c.worldMarket} room ${room.toBase58()} m=${c.firstM} ${c.sourceRef}`);
    if (o.dryRun) continue;
    const ix = await client.createRoom(keeperKey.publicKey, {
      worldMarket,
      kind: c.kind,
      priceSource: c.source.type === "kalshi" ? 0 : 1,
      openTs: c.openTs,
      closeTs: c.closeTs,
      mainnetSlot: BigInt(await conn.getSlot()),
      firstM: c.firstM,
      sourceRef: c.sourceRef,
    });
    const sig = await send(client, [ix], keeperKey);
    const onChain = await client.fetchRoom(room);
    // Re-read before writing: the keeper may have recorded an open price meanwhile.
    writeRegistry(
      upsert(readRegistry(), {
        room: room.toBase58(),
        worldMarket: c.worldMarket,
        title: c.title,
        kind: c.kind,
        openTs: c.openTs,
        lockTs: onChain.lockTs.toNumber(),
        closeTs: c.closeTs,
        source: c.source,
        createdAt: Math.floor(Date.now() / 1000),
      }),
    );
    o.log(`  created ${sig}`);
  }
  return picked.length;
}
