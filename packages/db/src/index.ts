// One Postgres client for the indexer and the API. DATABASE_URL defaults to the local socket,
// which on the box is peer auth for user noyna.
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export * from "./schema";
export { schema };

/** Channel the indexer NOTIFYs on and the API LISTENs to; payload = `LiveEvent` JSON. */
export const LIVE_CHANNEL = "noyna_live";

/** Only new rows from recent transactions are announced; history is read from the routes. */
export type LiveEvent =
  | { type: "tick"; room: string; ts: number }
  | { type: "post"; room: string; tx: string; ix: number }
  | { type: "resolve" | "score"; room: string };

/** Events older than this (a backfill, a restart) are stored but not announced. */
export const LIVE_MAX_AGE_S = 120;

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? "postgres:///noyna";
}

export function connect(url = databaseUrl()) {
  const sql = postgres(url, { max: 5, onnotice: () => {} });
  return { sql, db: drizzle(sql, { schema }) };
}

export type Db = ReturnType<typeof connect>["db"];
export type Sql = ReturnType<typeof connect>["sql"];
