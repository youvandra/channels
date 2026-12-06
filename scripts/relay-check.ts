// T11 done-check for POST /calls: a fresh wallet signs a call and the relayer lands it; the same
// body sent again is refused; a message signed for another cluster is refused.
//   bun run relay:check [api base, default http://127.0.0.1:8787/api]
// Needs DEVNET_RPC (or the public devnet RPC) to read the program's genesis hash.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { callMessageBytes, NoynaClient } from "@app/sdk";
import { utils } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";
import deployments from "../packages/config/src/deployments.json";

const api = process.argv[2] ?? "http://127.0.0.1:8787/api";
const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const programId = new PublicKey(deployments.programs.noyna);
const client = new NoynaClient(
  new Connection(process.env.DEVNET_RPC ?? "https://api.devnet.solana.com", "confirmed"),
  programId,
);
const genesis = await client.genesisHash();
const now = Math.floor(Date.now() / 1000);

type ApiRoom = { address: string; status: string; openTs: number; lockTs: number };
const { rooms } = (await (await fetch(`${api}/rooms?status=open&limit=100`)).json()) as { rooms: ApiRoom[] };
const room = rooms.find((r) => r.openTs <= now && r.lockTs > now + 120);
if (!room) throw new Error("no open room before its lock");

const wallet = Keypair.generate();
function body(genesisHash: string, nonce: number) {
  const call = { pBps: 6100, claim: "Relay check.", nonce, expiry: now + 300 };
  const message = callMessageBytes({
    genesisHash,
    programId,
    room: new PublicKey(room.address),
    ...call,
    nonce: BigInt(nonce),
  });
  const signature = utils.bytes.bs58.encode(nacl.sign.detached(message, wallet.secretKey));
  return { authority: wallet.publicKey.toBase58(), room: room.address, ...call, signature };
}
async function post(b: unknown) {
  const r = await fetch(`${api}/calls`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(b),
  });
  return {
    status: r.status,
    json: (await r.json()) as { signature?: string; code?: string; error?: string },
  };
}

const results: [string, boolean, string][] = [];
const first = body(genesis, Date.now());
const sent = await post(first);
results.push([
  "fresh wallet call lands",
  sent.status === 200 && !!sent.json.signature,
  `${sent.status} https://solscan.io/tx/${sent.json.signature}?cluster=devnet`,
]);

const replay = await post(first);
results.push(["replayed message refused", replay.status !== 200, `${replay.status} ${replay.json.code}`]);

const wrong = await post(body(MAINNET_GENESIS, Date.now() + 1));
results.push(["wrong-cluster message refused", wrong.status !== 200, `${wrong.status} ${wrong.json.code}`]);

console.log(`room ${room.address}\nwallet ${wallet.publicKey.toBase58()}`);
for (const [name, ok, detail] of results) console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${detail}`);
// The check wallet is ours: record it so /stats leaves it out of the outside numbers. Commit the file.
if (sent.status === 200) {
  const path = join(import.meta.dirname, "../packages/config/src/deployments.json");
  const testWallets = [...(deployments.testWallets ?? []), wallet.publicKey.toBase58()];
  writeFileSync(path, `${JSON.stringify({ ...deployments, testWallets }, null, 2)}\n`);
  console.log("added the wallet to deployments.json testWallets");
}
if (results.some(([, ok]) => !ok)) process.exit(1);
