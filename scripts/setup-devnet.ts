// Devnet setup after `solana program deploy`: initialize, register the four houses, fund the
// service keys, write the scoring pre-registration memo, send one signed test call, and write
// packages/config/src/deployments.json. Safe to re-run: every step checks chain state first.
//
// Keys: the owner wallet (~/.config/solana/id.json) is upgrade authority, admin and payer.
// Service keys live outside the repo in ~/.config/noyna/devnet/ and are created on first run.
//
// Usage: bun scripts/setup-devnet.ts            (RPC_URL overrides the public devnet endpoint)

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { NoynaClient, PriceSource, RoomKind } from "@app/sdk";
import { Wallet } from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  type Signer,
  SystemProgram,
  sendAndConfirmTransaction,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import nacl from "tweetnacl";

const ROOT = join(import.meta.dir, "..");
const RPC = process.env.RPC_URL ?? "https://api.devnet.solana.com";
const KEY_DIR = join(homedir(), ".config/noyna/devnet");
const OWNER_PATH = join(homedir(), ".config/solana/id.json");
const PROGRAM_KEYPAIR = join(ROOT, "target/deploy/noyna-keypair.json");
const DEPLOYMENTS = join(ROOT, "packages/config/src/deployments.json");
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const UPGRADEABLE_LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");

const HOUSES = ["ChainFlow", "CrossMarket", "Quant", "NewsHound"] as const;
// Lamports each service key is topped up to.
const FUND = { keeper: 1, resolver: 0.2, relayer: 1, house: 0.2 } as const;

function readKey(path: string): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8")) as number[]));
}

function loadOrCreate(name: string): Keypair {
  const path = join(KEY_DIR, `${name}.json`);
  if (existsSync(path)) return readKey(path);
  const k = Keypair.generate();
  writeFileSync(path, JSON.stringify(Array.from(k.secretKey)), { mode: 0o600 });
  console.log(`created ${path}`);
  return k;
}

async function send(conn: Connection, ixs: TransactionInstruction[], signers: Signer[]): Promise<string> {
  return sendAndConfirmTransaction(conn, new Transaction().add(...ixs), signers, { commitment: "confirmed" });
}

async function main(): Promise<void> {
  mkdirSync(KEY_DIR, { recursive: true, mode: 0o700 });
  const conn = new Connection(RPC, "confirmed");
  const owner = readKey(OWNER_PATH);
  const programId = readKey(PROGRAM_KEYPAIR).publicKey;
  const keeper = loadOrCreate("keeper");
  const resolver = loadOrCreate("resolver");
  const relayer = loadOrCreate("relayer");
  const houses = HOUSES.map((name) => ({ name, key: loadOrCreate(`house-${name.toLowerCase()}`) }));
  const client = new NoynaClient(conn, programId, new Wallet(owner));

  const programAccount = await conn.getAccountInfo(programId);
  if (!programAccount?.executable)
    throw new Error(`program ${programId.toBase58()} is not deployed on ${RPC}`);
  const [programData] = PublicKey.findProgramAddressSync([programId.toBytes()], UPGRADEABLE_LOADER);
  const genesis = await conn.getGenesisHash();
  console.log(`program ${programId.toBase58()} on ${RPC}, genesis ${genesis}`);

  // 1. Config
  if (!(await conn.getAccountInfo(client.config))) {
    const ix = await client.initialize({
      authority: owner.publicKey,
      programData,
      admin: owner.publicKey,
      keeper: keeper.publicKey,
      resolver: resolver.publicKey,
      relayer: relayer.publicKey,
      genesisHash: new PublicKey(genesis).toBytes(),
    });
    console.log(`initialize ${await send(conn, [ix], [owner])}`);
  }
  const cfg = await client.fetchConfig();
  if (new PublicKey(Uint8Array.from(cfg.genesisHash)).toBase58() !== genesis)
    throw new Error("config genesis differs");

  // 2. Houses
  for (const h of houses) {
    if (await client.fetchForecaster(h.key.publicKey)) continue;
    const ix = await client.registerHouse(owner.publicKey, h.key.publicKey, h.name);
    console.log(`register ${h.name} ${await send(conn, [ix], [owner])}`);
  }

  // 3. Funding
  const targets: [PublicKey, number][] = [
    [keeper.publicKey, FUND.keeper],
    [resolver.publicKey, FUND.resolver],
    [relayer.publicKey, FUND.relayer],
    ...houses.map((h): [PublicKey, number] => [h.key.publicKey, FUND.house]),
  ];
  const transfers: TransactionInstruction[] = [];
  for (const [to, sol] of targets) {
    const want = Math.round(sol * LAMPORTS_PER_SOL);
    const have = await conn.getBalance(to);
    if (have < want)
      transfers.push(
        SystemProgram.transfer({ fromPubkey: owner.publicKey, toPubkey: to, lamports: want - have }),
      );
  }
  if (transfers.length > 0)
    console.log(`fund ${transfers.length} keys ${await send(conn, transfers, [owner])}`);

  const previous = existsSync(DEPLOYMENTS) ? JSON.parse(readFileSync(DEPLOYMENTS, "utf8")) : {};

  // 4. Pre-registration: sha256 of the scoring spec, written on chain before any real room.
  const scoringSha256 = createHash("sha256")
    .update(readFileSync(join(ROOT, "docs/spec/scoring.md")))
    .digest("hex");
  let prereg = previous.prereg;
  if (prereg?.scoringSha256 !== scoringSha256 || prereg?.programId !== programId.toBase58()) {
    const memo = new TransactionInstruction({
      programId: MEMO,
      keys: [{ pubkey: owner.publicKey, isSigner: true, isWritable: false }],
      data: Buffer.from(`noyna:v1 prereg program=${programId.toBase58()} scoring.md sha256=${scoringSha256}`),
    });
    prereg = { programId: programId.toBase58(), scoringSha256, signature: await send(conn, [memo], [owner]) };
    console.log(`prereg ${prereg.signature}`);
  }

  // 4b. Agents pre-registration: sha256 of the agents' prompts and rules, before they post.
  const agentsSha256 = createHash("sha256")
    .update(readFileSync(join(ROOT, "docs/spec/agents.md")))
    .digest("hex");
  let preregAgents = previous.preregAgents;
  if (preregAgents?.agentsSha256 !== agentsSha256 || preregAgents?.programId !== programId.toBase58()) {
    const memo = new TransactionInstruction({
      programId: MEMO,
      keys: [{ pubkey: owner.publicKey, isSigner: true, isWritable: false }],
      data: Buffer.from(`noyna:v1 prereg program=${programId.toBase58()} agents.md sha256=${agentsSha256}`),
    });
    preregAgents = {
      programId: programId.toBase58(),
      agentsSha256,
      signature: await send(conn, [memo], [owner]),
    };
    console.log(`prereg agents ${preregAgents.signature}`);
  }

  // 5. Smoke test: a throwaway wallet signs one call; the relayer submits it. The room and
  //    wallet are recorded so the indexer can leave them out of every number.
  let smoke = previous.smoke;
  if (smoke?.programId !== programId.toBase58()) {
    const worldMarket = Keypair.generate().publicKey;
    const now = Math.floor(Date.now() / 1000);
    const create = await client.createRoom(keeper.publicKey, {
      worldMarket,
      kind: RoomKind.Control,
      priceSource: PriceSource.PythFair,
      openTs: now,
      closeTs: now + 3600,
      mainnetSlot: 0n,
      firstM: 5000,
      sourceRef: "smoke-test",
    });
    const createSig = await send(conn, [create], [keeper]);
    const room = client.room(worldMarket);
    const wallet = Keypair.generate();
    const call = {
      authority: wallet.publicKey,
      pBps: 5500,
      claim: "Devnet smoke test.",
      nonce: BigInt(Date.now()),
      expiry: Math.floor(Date.now() / 1000) + 300,
    };
    const message = client.messageFor(room, call, genesis);
    const signature = nacl.sign.detached(message, wallet.secretKey);
    const ixs = await client.postSigned(relayer.publicKey, room, call, signature);
    const postSig = await send(conn, ixs, [relayer]);
    const fr = await client.fetchForecasterRoom(room, wallet.publicKey);
    if (!fr?.posted || fr.q !== 5500) throw new Error("smoke call did not land");
    smoke = {
      programId: programId.toBase58(),
      worldMarket: worldMarket.toBase58(),
      room: room.toBase58(),
      wallet: wallet.publicKey.toBase58(),
      createRoom: createSig,
      postSigned: postSig,
    };
    console.log(`smoke room ${smoke.room}\nsmoke post ${postSig}`);
  }

  const out = {
    cluster: "devnet",
    genesisHash: genesis,
    programs: { noyna: programId.toBase58() },
    config: client.config.toBase58(),
    keys: {
      upgradeAuthority: owner.publicKey.toBase58(),
      admin: owner.publicKey.toBase58(),
      keeper: keeper.publicKey.toBase58(),
      resolver: resolver.publicKey.toBase58(),
      relayer: relayer.publicKey.toBase58(),
    },
    houses: Object.fromEntries(houses.map((h) => [h.name, h.key.publicKey.toBase58()])),
    prereg,
    preregAgents,
    smoke,
    testWallets: previous.testWallets ?? [],
  };
  writeFileSync(DEPLOYMENTS, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`wrote ${DEPLOYMENTS}`);
  console.log(`explorer https://solscan.io/account/${programId.toBase58()}?cluster=devnet`);
}

await main();
