// Opens rooms on devnet for World markets found by discovery, and records each room's source.
// T07's rollover runs the same steps on a schedule.
//   bun src/cli/open-rooms.ts --control 1 --main 2 [--dry-run]
import { parseArgs } from "node:util";
import { PublicKey } from "@solana/web3.js";
import { clientFor, send } from "../chain";
import { type Candidate, discover, mainCandidate, pickWorldMarket } from "../discover";
import { loadKey, mainnet } from "../env";
import { readRegistry, upsert, writeRegistry } from "../registry";

const { values } = parseArgs({
  options: {
    control: { type: "string", default: "1" },
    main: { type: "string", default: "2" },
    "dry-run": { type: "boolean", default: false },
  },
});
const wantControl = Number(values.control);
const wantMain = Number(values.main);

const keeper = loadKey("keeper");
const client = clientFor(keeper);
const conn = mainnet();
const now = Date.now();
const found = await discover(conn, now);

const exists = async (worldMarket: string) =>
  (await client.program.provider.connection.getAccountInfo(client.room(new PublicKey(worldMarket)))) !== null;

const picked: Candidate[] = [];
for (const c of found.control) {
  if (picked.length >= wantControl) break;
  if (!(await exists(c.worldMarket))) picked.push(c);
}
let mains = 0;
for (const g of found.main) {
  if (mains >= wantMain) break;
  // Lock is ≥ 15 min before close and T must be ≥ 10 min: skip games ending within 30 min.
  if (g.endMs - now < 30 * 60_000) continue;
  const world = await pickWorldMarket(conn, g);
  if (!world || (await exists(world))) continue;
  picked.push(mainCandidate(g, world, now));
  mains++;
}

let registry = readRegistry();
for (const c of picked) {
  const worldMarket = new PublicKey(c.worldMarket);
  const room = client.room(worldMarket);
  console.log(
    `${c.title}\n  world ${c.worldMarket}\n  room ${room.toBase58()}  m=${c.firstM}  ${c.sourceRef}`,
  );
  if (values["dry-run"]) continue;
  const ix = await client.createRoom(keeper.publicKey, {
    worldMarket,
    kind: c.kind,
    priceSource: c.source.type === "kalshi" ? 0 : 1,
    openTs: c.openTs,
    closeTs: c.closeTs,
    mainnetSlot: BigInt(await conn.getSlot()),
    firstM: c.firstM,
    sourceRef: c.sourceRef,
  });
  const sig = await send(client, [ix], keeper);
  const onChain = await client.fetchRoom(room);
  registry = upsert(registry, {
    room: room.toBase58(),
    worldMarket: c.worldMarket,
    title: c.title,
    kind: c.kind,
    openTs: c.openTs,
    lockTs: onChain.lockTs.toNumber(),
    closeTs: c.closeTs,
    source: c.source,
    createdAt: Math.floor(Date.now() / 1000),
  });
  writeRegistry(registry);
  console.log(`  created ${sig}`);
}
console.log(`${picked.length} rooms ${values["dry-run"] ? "found" : "opened"}`);
