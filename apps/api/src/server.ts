// The API process: one Postgres pool, one LISTEN connection fanned out to every SSE client.
// Run: bun run --filter @app/api api   (PORT, default 8787, on 127.0.0.1 behind Caddy)
import { connect, LIVE_CHANNEL, type LiveEvent } from "@app/db";
import { z } from "zod";
import { createApp, type Live } from "./app";

const env = z
  .object({
    PORT: z.coerce.number().int().positive().default(8787),
    HOST: z.string().default("127.0.0.1"),
    GIT_SHA: z.string().default("dev"),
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

const app = createApp({ db, live, version: env.GIT_SHA });
Bun.serve({ port: env.PORT, hostname: env.HOST, fetch: app.fetch, idleTimeout: 0 });
console.log(new Date().toISOString(), `api on http://${env.HOST}:${env.PORT}/api`);
