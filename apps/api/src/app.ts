// Routes (docs/spec/api.md), mounted under /api where Caddy sends them. Every body is checked
// against its zod schema before it leaves. POST /calls relays Your Call (relay.ts); /og (T19) comes later.
import { ops } from "@app/config/constants";
import { sentenceFor } from "@app/core/errors";
import * as schemas from "@app/core/schemas";
import type { Db, LiveEvent } from "@app/db";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import type { CountryOf } from "./geo";
import * as q from "./queries";
import type { Relayer } from "./relay";
import { ranked, tradeLinksFor } from "./shape";

export type Live = { subscribe(room: string, fn: (e: LiveEvent) => void): () => void };

export type AppDeps = {
  db: Db;
  live: Live;
  now?: () => number;
  version?: string;
  /** null: calls are paused (no relayer key or salt on this host). */
  relayer?: Relayer | null;
  /** Salt of relay_log hashes, for the sybil filter in /stats. */
  relaySalt?: string | null;
  /** Country of a client address (GeoIP). Without it only a CDN country header counts. */
  countryOf?: CountryOf;
};

const roomsQuery = z.object({
  status: z.enum(["open", "closed", "resolved"]).optional(),
  kind: z.enum(["main", "control"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.coerce.number().int().min(0).default(0),
});
const scoreboardQuery = z.object({
  kind: z.enum(["house", "user"]).default("house"),
  window: z.enum(["7d", "all"]).default("all"),
});
const address = z.string().min(32).max(44);

export function createApp({
  db,
  live,
  now = () => Math.floor(Date.now() / 1000),
  version = "dev",
  relayer = null,
  relaySalt = null,
  countryOf = () => undefined,
}: AppDeps) {
  const app = new Hono().basePath("/api");
  const ctx = (country: string | undefined): q.Ctx => ({
    db,
    now: now(),
    tradeLinks: tradeLinksFor(country),
  });
  // A CDN in front may name the country; Caddy strips those headers from clients, so on the box
  // the GeoIP lookup of the client address decides.
  const country = (h: (n: string) => string | undefined) =>
    h("cf-ipcountry") ?? h("x-country") ?? countryOf(clientIp(h));

  app.onError((err, c) => {
    console.error(new Date().toISOString(), c.req.method, c.req.path, err.message);
    return c.json({ error: "Something went wrong on our side." }, 500);
  });
  app.notFound((c) => c.json({ error: "Not found." }, 404));

  app.get("/health", async (c) => {
    const h = await q.health(db, now());
    const ok = h.lastTickAgeS !== null && h.lastTickAgeS <= ops.healthMaxTickAgeS;
    c.header("Cache-Control", "no-store");
    return c.json({ ok, ...h, version }, ok ? 200 : 503);
  });

  app.get("/rooms", async (c) => {
    const f = roomsQuery.safeParse(c.req.query());
    if (!f.success) return c.json({ error: "Check the filters." }, 400);
    const out = await q.listRooms(ctx(country(c.req.header.bind(c.req))), {
      ...f.data,
      offset: f.data.cursor,
    });
    return c.json({ rooms: z.array(schemas.room).parse(out.rooms), cursor: out.cursor });
  });

  app.get("/rooms/:id", async (c) => {
    const id = address.safeParse(c.req.param("id"));
    if (!id.success) return c.json({ error: "Not found." }, 404);
    const d = await q.roomDetail(ctx(country(c.req.header.bind(c.req))), id.data);
    if (!d) return c.json({ error: "Not found." }, 404);
    return c.json({
      room: schemas.room.parse(d.room),
      posts: z.array(schemas.post).parse(d.posts),
      ticks: z.array(schemas.tick).parse(d.ticks),
      forecasters: z.array(schemas.roomForecaster).parse(d.forecasters),
    });
  });

  app.get("/rooms/:id/stream", async (c) => {
    const id = address.safeParse(c.req.param("id"));
    if (!id.success) return c.json({ error: "Not found." }, 404);
    const room = id.data;
    const tradeLinks = tradeLinksFor(country(c.req.header.bind(c.req)));
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      const queue: LiveEvent[] = [];
      let wake: (() => void) | null = null;
      const off = live.subscribe(room, (e) => {
        queue.push(e);
        wake?.();
      });
      // One heartbeat at once: proxies hold the response headers until the first bytes, so
      // without it a client only learns the stream is open after 15 s.
      await stream.writeSSE({ event: "heartbeat", data: String(now()) });
      const beat = setInterval(() => {
        stream.writeSSE({ event: "heartbeat", data: String(now()) }).catch(() => {});
      }, ops.sseHeartbeatS * 1000);
      stream.onAbort(() => {
        off();
        clearInterval(beat);
        wake?.();
      });
      while (!stream.aborted) {
        const e = queue.shift();
        if (!e) {
          await new Promise<void>((r) => {
            wake = r;
          });
          wake = null;
          continue;
        }
        const body = await liveBody(e, tradeLinks);
        if (body !== null) await stream.writeSSE({ event: e.type, data: JSON.stringify(body) });
      }
    });
  });

  /** The body of each live event: tick -> Tick, post -> Post, resolve -> Room, score -> RoomForecaster[]. */
  async function liveBody(e: LiveEvent, tradeLinks: boolean): Promise<unknown> {
    if (e.type === "tick") {
      const v = await q.tickAt(db, e.room, e.ts);
      return v && schemas.tick.parse(v);
    }
    if (e.type === "post") {
      const v = await q.postAt(db, e.tx, e.ix);
      return v && schemas.post.parse(v);
    }
    const d = await q.roomDetail({ db, now: now(), tradeLinks }, e.room);
    if (!d) return null;
    return e.type === "resolve"
      ? schemas.room.parse(d.room)
      : z.array(schemas.roomForecaster).parse(d.forecasters);
  }

  app.get("/forecasters/:id", async (c) => {
    const id = address.safeParse(c.req.param("id"));
    if (!id.success) return c.json({ error: "Not found." }, 404);
    const d = await q.forecasterDetail(ctx(country(c.req.header.bind(c.req))), id.data);
    if (!d) return c.json({ error: "Not found." }, 404);
    return c.json({
      forecaster: schemas.forecasterStats.parse(d.forecaster),
      rooms: z.array(schemas.roomResult).parse(d.rooms),
      posts: z.array(schemas.post).parse(d.posts),
    });
  });

  app.get("/scoreboard", async (c) => {
    const f = scoreboardQuery.safeParse(c.req.query());
    if (!f.success) return c.json({ error: "Check the filters." }, 400);
    const since = f.data.window === "7d" ? now() - 7 * 86_400 : null;
    const rows = await q.scoreboardRows(db, f.data.kind, since, ranked);
    return c.json({ rows: z.array(schemas.forecasterStats).parse(rows) });
  });

  app.get("/stats", async (c) => {
    c.header("Cache-Control", "public, max-age=30");
    return c.json(schemas.stats.parse(await q.stats(db, now(), relaySalt)));
  });

  app.post("/calls", async (c) => {
    if (!relayer) return c.json({ error: sentenceFor("Paused"), code: "Paused" }, 503);
    const body = await c.req.json().catch(() => null);
    const ip = clientIp(c.req.header.bind(c.req));
    const r = await relayer.handle(body, ip);
    if ("signature" in r.body) return c.json(r.body, 200);
    return c.json({ error: sentenceFor(r.body.error), code: r.body.error }, r.status);
  });

  return app;
}

/** Caddy sets X-Forwarded-For to the client address; direct hits fall back to a fixed key. */
function clientIp(h: (n: string) => string | undefined): string {
  return h("x-forwarded-for")?.split(",")[0]?.trim() || "direct";
}
