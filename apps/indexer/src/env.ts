// Every setting the indexer reads. On the box these come from /etc/noyna/services.env.
import { join } from "node:path";
import { current } from "@app/config/deployments";
import { Connection } from "@solana/web3.js";
import { z } from "zod";

const schema = z.object({
  DEVNET_RPC: z.string().url().default("https://api.devnet.solana.com"),
  MAINNET_RPC: z.string().url().default("https://api.mainnet-beta.solana.com"),
  /** The services' data folder: rooms.json (titles) and archive/ (quotes, World snapshots). */
  DATA_DIR: z.string().default(join(import.meta.dirname, "../../services/data")),
  /** Seconds between history polls; the log subscription covers the gap. */
  INDEXER_POLL_S: z.coerce.number().int().positive().default(15),
});

export const env = schema.parse(process.env);

export function programId(): string {
  const id = current.programs.noyna;
  if (!id) throw new Error("no noyna program in deployments.json");
  return id;
}

export const devnet = () => new Connection(env.DEVNET_RPC, "confirmed");
export const mainnet = () => new Connection(env.MAINNET_RPC, "confirmed");
