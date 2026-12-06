// The API process: one Postgres pool, one LISTEN connection fanned out to every SSE client.
// Run: bun run --filter @app/api api   (PORT, default 8787, on 127.0.0.1 behind Caddy)
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { current } from "@app/config/deployments";
import { connect, LIVE_CHANNEL, type LiveEvent } from "@app/db";
import { NoynaClient } from "@app/sdk";
import { Wallet } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { createApp, type Live } from "./app";
import { openGeo } from "./geo";
import { Relayer } from "./relay";

const env = z
  .object({
    PORT: z.coerce.number().int().positive().default(8787),
    HOST: z.string().default("127.0.0.1"),
    GIT_SHA: z.string().default("dev"),
    DEVNET_RPC: z.string().url().default("https://api.devnet.solana.com"),
    KEY_DIR: z.string().default(join(homedir(), ".config/noyna/devnet")),
    /** Salt for relay_log hashes. Without it (or without the relayer key) calls are paused. */
    RELAY_SALT: z.string().min(16).optional(),
    /** DB-IP country database (mmdb). Without it trade links stay hidden. */
    GEOIP_DB: z.string().optional(),
  })
  .parse(process.env);

const { db, sql } = connect();

const listeners = new Map<string, Set<(e: LiveEvent) => void>>();
const live: Live = {
  subscribe(room, fn) {
    const set = listeners.get(room) ?? new Set();
    set.add(fn);
    listeners.set(room, set);
    return () => {
      set.delete(fn);
      if (!set.size) listeners.delete(room);
    };
  },
};
await sql.listen(LIVE_CHANNEL, (payload) => {
  const e = JSON.parse(payload) as LiveEvent;
  for (const fn of listeners.get(e.room) ?? []) fn(e);
});

function relayer(): Relayer | null {
  const keyPath = join(env.KEY_DIR, "relayer.json");
  const programId = current.programs.noyna;
  if (!env.RELAY_SALT || !existsSync(keyPath) || !programId) {
    console.warn(new Date().toISOString(), "calls paused: RELAY_SALT, relayer key or program id missing");
    return null;
  }
  const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keyPath, "utf8")) as number[]));
  const connection = new Connection(env.DEVNET_RPC, "confirmed");
  const client = new NoynaClient(connection, new PublicKey(programId), new Wallet(payer));
  console.log(new Date().toISOString(), `relayer ${payer.publicKey.toBase58()}`);
  return new Relayer({ db, client, connection, payer, salt: env.RELAY_SALT });
}

const app = createApp({
  db,
  live,
  version: env.GIT_SHA,
  relayer: relayer(),
  relaySalt: env.RELAY_SALT ?? null,
  countryOf: env.GEOIP_DB ? openGeo(env.GEOIP_DB) : undefined,
});
Bun.serve({ port: env.PORT, hostname: env.HOST, fetch: app.fetch, idleTimeout: 0 });
console.log(new Date().toISOString(), `api on http://${env.HOST}:${env.PORT}/api`);
