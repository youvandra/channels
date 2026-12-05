// Writes program events into Postgres. Every step is idempotent (keys from the chain, counts
// recomputed from rows), so the backfill and the live log feed may overlap or repeat freely.
import { createHash } from "node:crypto";
import { current } from "@app/config/deployments";
import { roomEValue } from "@app/core/significance";
import {
  cursors,
  type Db,
  forecasterRooms,
  forecasters,
  LIVE_CHANNEL,
  LIVE_MAX_AGE_S,
  type LiveEvent,
  posts,
  quotes,
  rooms,
  ticks,
  worldSnapshots,
} from "@app/db";
import type { LocatedEvent } from "@app/sdk";
import { and, count, eq, sql } from "drizzle-orm";
import { archived, category, readTitles, worldEventTicker } from "./meta";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type ForecasterInfo = { authority: string; kind: "house" | "user"; name: string | null };

export type Deps = {
  dataDir: string;
  /** Reads the Forecaster account (authority, kind, name) for an address not yet in the table. */
  lookupForecaster: (address: string) => Promise<ForecasterInfo | null>;
};

const hex = (b: number[] | Uint8Array) => Buffer.from(b).toString("hex");
const num = (v: { toString(): string } | number) => Number(v.toString());
const OWNER_KEYS = new Set([...Object.values(current.keys ?? {}), ...Object.values(current.houses ?? {})]);

export type TxEvents = { signature: string; slot: number; events: LocatedEvent[] };

/**
 * Applies one transaction's events and, with `cursor`, records it as the last one processed, all in
 * one database transaction. A transaction with no events (finalize, close) still moves the cursor.
 */
export async function ingestTx(
  db: Db,
  deps: Deps,
  { signature, slot, events }: TxEvents,
  cursor?: string,
  now = Math.floor(Date.now() / 1000),
) {
  const unknown = new Set<string>();
  for (const e of events) {
    if (e.name === "enrollEvent" || e.name === "postEvent" || e.name === "scoreEvent")
      unknown.add(e.data.forecaster.toBase58());
  }
  const known = unknown.size
    ? await db
        .select({ a: forecasters.address })
        .from(forecasters)
        .where(sql`${forecasters.address} in ${[...unknown]}`)
    : [];
  for (const k of known) unknown.delete(k.a);
  const looked = new Map<string, ForecasterInfo | null>();
  for (const a of unknown) looked.set(a, await deps.lookupForecaster(a));

  const live: LiveEvent[] = [];
  await db.transaction(async (tx) => {
    for (const e of events) {
      const ev = await applyEvent(tx, deps, e, looked);
      const recent = e.blockTime !== null && now - e.blockTime <= LIVE_MAX_AGE_S;
      if (ev && recent) live.push(ev);
    }
    if (cursor) {
      await tx
        .insert(cursors)
        .values({ name: cursor, signature, slot })
        .onConflictDoUpdate({ target: cursors.name, set: { signature, slot } });
    }
    for (const ev of live) await tx.execute(sql`select pg_notify(${LIVE_CHANNEL}, ${JSON.stringify(ev)})`);
  });
  return live;
}

async function ensureForecaster(
  tx: Tx,
  address: string,
  info: ForecasterInfo | null | undefined,
  ts: number,
) {
  if (!info) return;
  await tx
    .insert(forecasters)
    .values({
      address,
      authority: info.authority,
      kind: info.kind,
      name: info.name,
      firstSeen: ts,
      outside: info.kind === "user" && !OWNER_KEYS.has(info.authority),
    })
    .onConflictDoNothing();
}

async function applyEvent(
  tx: Tx,
  deps: Deps,
  e: LocatedEvent,
  looked: Map<string, ForecasterInfo | null>,
): Promise<LiveEvent | null> {
  switch (e.name) {
    case "roomCreated": {
      const d = e.data;
      const room = d.room.toBase58();
      const sourceRef = d.sourceRef;
      await tx
        .insert(rooms)
        .values({
          address: room,
          worldMarket: d.worldMarket.toBase58(),
          kind: d.kind === 0 ? "control" : "main",
          priceSource: d.priceSource === 0 ? "kalshi" : "pyth",
          sourceRef,
          status: "open",
          openTs: num(d.openTs),
          lockTs: num(d.lockTs),
          closeTs: num(d.closeTs),
          firstM: d.firstM,
          lastM: d.firstM,
          lastMTs: num(d.openTs),
          title: readTitles(deps.dataDir).get(room) ?? null,
          eventTicker: worldEventTicker(sourceRef),
          category: category(sourceRef),
          createdSlot: e.slot,
          createdTx: e.signature,
        })
        .onConflictDoNothing();
      return null;
    }
    case "priceEvent": {
      const d = e.data;
      const room = d.room.toBase58();
      const ts = num(d.ts);
      const sourceHash = hex(d.sourceHash);
      const added = await tx
        .insert(ticks)
        .values({ room, ts, mBps: d.m, sourceHash, tx: e.signature })
        .onConflictDoNothing()
        .returning({ ts: ticks.ts });
      await tx
        .update(rooms)
        .set({ lastM: d.m, lastMTs: ts })
        .where(and(eq(rooms.address, room), sql`${rooms.lastMTs} <= ${ts}`));
      const raw = archived(deps.dataDir, room, sourceHash, "json");
      if (raw && createHash("sha256").update(raw).digest("hex") === sourceHash) {
        const quote = JSON.parse(raw.toString("utf8")) as {
          source?: string;
          reads?: { fetchedAt?: number }[];
        };
        const fetchedMs = quote.reads?.[0]?.fetchedAt;
        await tx
          .insert(quotes)
          .values({
            sourceHash,
            room,
            source: quote.source ?? null,
            fetchedAt: fetchedMs ? Math.floor(fetchedMs / 1000) : null,
            raw: quote,
          })
          .onConflictDoNothing();
      }
      return added.length ? { type: "tick", room, ts } : null;
    }
    case "enrollEvent": {
      const d = e.data;
      const forecaster = d.forecaster.toBase58();
      await ensureForecaster(tx, forecaster, looked.get(forecaster), num(d.ts));
      await tx
        .insert(forecasterRooms)
        .values({ room: d.room.toBase58(), forecaster, joinedTs: num(d.ts), late: d.late })
        .onConflictDoNothing();
      return null;
    }
    case "postEvent": {
      const d = e.data;
      const room = d.room.toBase58();
      const forecaster = d.forecaster.toBase58();
      const ts = num(d.ts);
      const kind = d.kind === 0 ? "house" : "user";
      await ensureForecaster(
        tx,
        forecaster,
        looked.get(forecaster) ?? { authority: d.authority.toBase58(), kind, name: null },
        ts,
      );
      const added = await tx
        .insert(posts)
        .values({
          tx: e.signature,
          ix: e.ix,
          room,
          forecaster,
          authority: d.authority.toBase58(),
          kind,
          via: d.via === 1 ? "signed" : "direct",
          ts,
          postIndex: d.postIndex,
          pRaw: d.pRaw,
          qBps: d.q,
          qPrev: d.qPrev,
          mBps: d.m,
          mTs: num(d.mTs),
          claim: d.claim,
          nonce: d.nonce.toString(),
        })
        .onConflictDoNothing()
        .returning({ tx: posts.tx });
      // A first post_signed enrolls too (EnrollEvent in the same tx); a direct post needs enroll first.
      await tx.insert(forecasterRooms).values({ room, forecaster, joinedTs: ts }).onConflictDoNothing();
      const [c] = await tx
        .select({ n: count() })
        .from(posts)
        .where(and(eq(posts.room, room), eq(posts.forecaster, forecaster)));
      const [last] = await tx
        .select({ q: posts.qBps })
        .from(posts)
        .where(and(eq(posts.room, room), eq(posts.forecaster, forecaster)))
        .orderBy(sql`${posts.ts} desc, ${posts.postIndex} desc`)
        .limit(1);
      await tx
        .update(forecasterRooms)
        .set({ posted: true, postCount: c?.n ?? 0, lastQ: last?.q ?? null })
        .where(and(eq(forecasterRooms.room, room), eq(forecasterRooms.forecaster, forecaster)));
      await refreshForecaster(tx, forecaster);
      return added.length ? { type: "post", room, tx: e.signature, ix: e.ix } : null;
    }
    case "resolveEvent": {
      const d = e.data;
      const room = d.room.toBase58();
      const snapshotHash = hex(d.snapshotHash);
      await tx
        .update(rooms)
        .set({
          status: d.voided ? "void" : "resolved",
          voided: d.voided,
          outcomeBps: d.voided ? null : d.outcomeBps,
          resolvedSlot: num(d.mainnetSlot),
          resolvedTs: num(d.ts),
          snapshotHash,
        })
        .where(eq(rooms.address, room));
      const [r] = await tx.select({ w: rooms.worldMarket }).from(rooms).where(eq(rooms.address, room));
      const bin = archived(deps.dataDir, room, snapshotHash, "bin");
      const json = bin ? null : archived(deps.dataDir, room, snapshotHash, "json");
      if (r && (bin || json)) {
        await tx
          .insert(worldSnapshots)
          .values({
            snapshotHash,
            room,
            worldMarket: r.w,
            slot: num(d.mainnetSlot),
            raw: bin,
            resolveTx: json ? JSON.parse(json.toString("utf8")) : null,
          })
          .onConflictDoNothing();
      }
      return { type: "resolve", room };
    }
    case "scoreEvent": {
      const d = e.data;
      const room = d.room.toBase58();
      const forecaster = d.forecaster.toBase58();
      await ensureForecaster(tx, forecaster, looked.get(forecaster), e.blockTime ?? 0);
      await tx.insert(forecasterRooms).values({ room, forecaster, joinedTs: 0 }).onConflictDoNothing();
      await tx
        .update(forecasterRooms)
        .set({
          s: num(d.s),
          right: d.right,
          posted: d.posted,
          d1: num(d.d1),
          d2: num(d.d2),
          t: num(d.t),
          scored: true,
          eRoom: await eValueFor(tx, room, forecaster, d.outcomeBps),
        })
        .where(and(eq(forecasterRooms.room, room), eq(forecasterRooms.forecaster, forecaster)));
      await refreshForecaster(tx, forecaster);
      return { type: "score", room };
    }
  }
}

async function eValueFor(
  tx: Tx,
  room: string,
  forecaster: string,
  outcomeBps: number,
): Promise<number | null> {
  const [r] = await tx.select().from(rooms).where(eq(rooms.address, room));
  if (!r) return null;
  const t = await tx.select({ ts: ticks.ts, bps: ticks.mBps }).from(ticks).where(eq(ticks.room, room));
  const p = await tx
    .select({ ts: posts.ts, bps: posts.qBps })
    .from(posts)
    .where(and(eq(posts.room, room), eq(posts.forecaster, forecaster)));
  return roomEValue({ openTs: r.openTs, lockTs: r.lockTs, outcomeBps, firstM: r.firstM, ticks: t, posts: p });
}

/** Totals from rows, so replays never double count. Matches the program's Forecaster counters. */
async function refreshForecaster(tx: Tx, forecaster: string) {
  await tx.execute(sql`
    update forecasters f set
      rooms = coalesce(a.rooms, 0),
      rooms_posted = coalesce(a.rooms_posted, 0),
      rooms_right = coalesce(a.rooms_right, 0),
      score_sum = coalesce(a.score_sum, 0),
      posts = (select count(*) from posts p where p.forecaster = f.address)
    from (
      select count(*) filter (where scored) as rooms,
             count(*) filter (where scored and posted) as rooms_posted,
             count(*) filter (where scored and posted and "right") as rooms_right,
             sum(s) filter (where scored) as score_sum
      from forecaster_rooms where forecaster = ${forecaster}
    ) a
    where f.address = ${forecaster}`);
}
