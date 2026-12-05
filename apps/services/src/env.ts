// Every setting the services read. On the box these come from /etc/channels/*.env.

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { current } from "@app/config/deployments";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { z } from "zod";

const schema = z.object({
  DEVNET_RPC: z.string().url().default("https://api.devnet.solana.com"),
  MAINNET_RPC: z.string().url().default("https://api.mainnet-beta.solana.com"),
  KEY_DIR: z.string().default(join(homedir(), ".config/channels/devnet")),
  DATA_DIR: z.string().default(join(import.meta.dirname, "../data")),
});

export const env = schema.parse(process.env);

export function programId(): PublicKey {
  const id = current.programs.channels;
  if (!id) throw new Error("no channels program in deployments.json");
  return new PublicKey(id);
}

export function loadKey(name: string): Keypair {
  const raw = JSON.parse(readFileSync(join(env.KEY_DIR, `${name}.json`), "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

export const devnet = () => new Connection(env.DEVNET_RPC, "confirmed");
export const mainnet = () => new Connection(env.MAINNET_RPC, "confirmed");
