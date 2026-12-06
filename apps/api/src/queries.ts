// Reads behind each route. Rooms from the setup smoke test are left out of every answer.
import { relayer } from "@app/config/constants";
import { current } from "@app/config/deployments";
import type { ForecasterStats, Stats } from "@app/core/schemas";
import { type Db, forecasterRooms, forecasters, posts, rooms, ticks } from "@app/db";
import { and, asc, count, desc, eq, gte, inArray, ne, or, type SQL, sql } from "drizzle-orm";
import { type ForecasterRow, type ScoredRow, toPost, toRoom, toRoomForecaster, toStats } from "./shape";

const SMOKE = current.smoke?.room ?? "";
const notSmoke = ne(rooms.address, SMOKE);

/** Rooms and posts on one profile page. */
const PROFILE_LIMIT = 100;

export type Ctx = { db: Db; now: number; tradeLinks: boolean };

type Counts = { forecasters: number; posts: number; agentsBps: number | null };
const NO_COUNTS: Counts = { forecasters: 0, posts: 0, agentsBps: null };

/** Per room: forecasters, posts and the house agents' average call (latest call of each agent). */
async function roomCounts(db: Db, addresses: string[]) {
  if (!addresses.length) return new Map<string, Counts>();
  const f = await db
    .select({ room: forecasterRooms.room, n: count() })
    .from(forecasterRooms)
    .where(inArray(forecasterRooms.room, addresses))
    .groupBy(forecasterRooms.room);
  const p = await db
    .select({ room: posts.room, n: count() })
    .from(posts)
    .where(inArray(posts.room, addresses))
    .groupBy(posts.room);
  const latest = await db
    .selectDistinctOn([posts.room, posts.forecaster], { room: posts.room, q: posts.qBps })
    .from(posts)
    .where(and(inArray(posts.room, addresses), eq(posts.kind, "house")))
    .orderBy(posts.room, posts.forecaster, desc(posts.ts), desc(posts.postIndex));
  const out = new Map<string, Counts>(addresses.map((a) => [a, { ...NO_COUNTS }]));
  for (const r of f) {
    const c = out.get(r.room);
    if (c) c.forecasters = r.n;
  }
  for (const r of p) {
    const c = out.get(r.room);
    if (c) c.posts = r.n;
  }
  const qs = new Map<string, number[]>();
  for (const r of latest) qs.set(r.room, [...(qs.get(r.room) ?? []), r.q]);
  for (const [room, q] of qs) {
    const c = out.get(room);
    if (c) c.agentsBps = Math.round(q.reduce((a, b) => a + b, 0) / q.length);
  }
  return out;
}

export type RoomFilter = {
  status?: "open" | "closed" | "resolved";
  kind?: "main" | "control";
  limit: number;
  offset: number;
};

export async function listRooms({ db, now, tradeLinks }: Ctx, f: RoomFilter) {
  const where: SQL[] = [notSmoke];
  if (f.kind) where.push(eq(rooms.kind, f.kind));
  if (f.status === "open") where.push(eq(rooms.status, "open"), sql`${rooms.closeTs} > ${now}`);
  if (f.status === "closed") where.push(eq(rooms.status, "open"), sql`${rooms.closeTs} <= ${now}`);
  if (f.status === "resolved") where.push(inArray(rooms.status, ["resolved", "void"]));
  const order = f.status === "open" ? [asc(rooms.lockTs)] : [desc(rooms.closeTs)];
  const rows = await db
    .select()
    .from(rooms)
    .where(and(...where))
    .orderBy(...order, asc(rooms.address))
    .limit(f.limit + 1)
    .offset(f.offset);
  const page = rows.slice(0, f.limit);
  const counts = await roomCounts(
    db,
    page.map((r) => r.address),
  );
  return {
    rooms: page.map((r) => toRoom(r, counts.get(r.address) ?? NO_COUNTS, now, tradeLinks)),
    cursor: rows.length > f.limit ? String(f.offset + f.limit) : null,
  };
}

async function names(db: Db, addresses: string[]) {
  if (!addresses.length) return new Map<string, ForecasterRow>();
  const rows = await db.select().from(forecasters).where(inArray(forecasters.address, addresses));
  return new Map(rows.map((r) => [r.address, r]));
}

export async function roomDetail(ctx: Ctx, address: string) {
  const { db, now, tradeLinks } = ctx;
  if (address === SMOKE) return null;
  const [r] = await db.select().from(rooms).where(eq(rooms.address, address));
  if (!r) return null;
  const [p, t, fr, counts] = await Promise.all([
    db.select().from(posts).where(eq(posts.room, address)).orderBy(asc(posts.ts), asc(posts.postIndex)),
    db.select().from(ticks).where(eq(ticks.room, address)).orderBy(asc(ticks.ts)),
    db.select().from(forecasterRooms).where(eq(forecasterRooms.room, address)),
    roomCounts(db, [address]),
  ]);
  const who = await names(db, [...new Set([...fr.map((x) => x.forecaster), ...p.map((x) => x.forecaster)])]);
  const sByForecaster = new Map(fr.filter((x) => x.scored).map((x) => [x.forecaster, x.s]));
  return {
    room: toRoom(r, counts.get(address) ?? NO_COUNTS, now, tradeLinks),
    posts: p.map((x) =>
      toPost(x, who.get(x.forecaster)?.name ?? null, sByForecaster.get(x.forecaster) ?? null),
    ),
    ticks: t.map((x) => ({ room: x.room, ts: x.ts, mBps: x.mBps, sourceHash: x.sourceHash, tx: x.tx })),
    forecasters: fr.map((x) => toRoomForecaster(x, who.get(x.forecaster))),
  };
}

async function houseCount(db: Db): Promise<number> {
  const [r] = await db.select({ n: count() }).from(forecasters).where(eq(forecasters.kind, "house"));
  return r?.n ?? 0;
}

async function scoredRows(db: Db, forecaster: string[], sinceTs: number | null) {
  const where = [inArray(forecasterRooms.forecaster, forecaster), eq(forecasterRooms.scored, true), notSmoke];
  if (sinceTs !== null) where.push(gte(rooms.closeTs, sinceTs));
  return db
    .select({
      forecaster: forecasterRooms.forecaster,
      room: rooms,
      s: forecasterRooms.s,
      posted: forecasterRooms.posted,
      right: forecasterRooms.right,
      eRoom: forecasterRooms.eRoom,
      lastQ: forecasterRooms.lastQ,
      late: forecasterRooms.late,
    })
    .from(forecasterRooms)
    .innerJoin(rooms, eq(rooms.address, forecasterRooms.room))
    .where(and(...where))
    .orderBy(desc(rooms.closeTs));
}

const asScored = (r: Awaited<ReturnType<typeof scoredRows>>[number]): ScoredRow => ({
  kind: r.room.kind,
  openTs: r.room.openTs,
  lockTs: r.room.lockTs,
  s: r.s ?? 0,
  posted: r.posted,
  right: r.right ?? false,
  eRoom: r.eRoom,
});

async function postCounts(db: Db, addresses: string[]) {
  if (!addresses.length) return new Map<string, number>();
  const rows = await db
    .select({ f: posts.forecaster, n: count() })
    .from(posts)
    .where(and(inArray(posts.forecaster, addresses), ne(posts.room, SMOKE)))
    .groupBy(posts.forecaster);
  return new Map(rows.map((r) => [r.f, r.n]));
}

/**
 * One forecaster's record: statistics from its scored rooms, then every room it is in (scored or
 * not, newest first, so a fresh call shows before its room resolves) and its latest posts.
 */
export async function forecasterDetail(ctx: Ctx, id: string) {
  const { db, now, tradeLinks } = ctx;
  const [f] = await db
    .select()
    .from(forecasters)
    .where(or(eq(forecasters.address, id), eq(forecasters.authority, id)));
  if (!f) return null;
  const [scored, all, own, k, pc] = await Promise.all([
    scoredRows(db, [f.address], null),
    db
      .select({
        room: rooms,
        s: forecasterRooms.s,
        scored: forecasterRooms.scored,
        lastQ: forecasterRooms.lastQ,
        late: forecasterRooms.late,
      })
      .from(forecasterRooms)
      .innerJoin(rooms, eq(rooms.address, forecasterRooms.room))
      .where(and(eq(forecasterRooms.forecaster, f.address), notSmoke))
      .orderBy(desc(rooms.closeTs))
      .limit(PROFILE_LIMIT),
    db
      .select()
      .from(posts)
      .where(and(eq(posts.forecaster, f.address), ne(posts.room, SMOKE)))
      .orderBy(desc(posts.ts), desc(posts.postIndex))
      .limit(PROFILE_LIMIT),
    houseCount(db),
    postCounts(db, [f.address]),
  ]);
  const counts = await roomCounts(db, [
    ...new Set([...all.map((r) => r.room.address), ...own.map((p) => p.room)]),
  ]);
  const sByRoom = new Map(all.filter((r) => r.scored).map((r) => [r.room.address, r.s]));
  return {
    forecaster: toStats(f, scored.map(asScored), pc.get(f.address) ?? 0, k),
    rooms: all.map((r) => ({
      room: toRoom(r.room, counts.get(r.room.address) ?? NO_COUNTS, now, tradeLinks),
      qBps: r.lastQ,
      sE8: r.scored ? r.s : null,
      late: r.late,
    })),
    posts: own.map((p) => toPost(p, f.name, sByRoom.get(p.room) ?? null)),
  };
}

export async function scoreboardRows(
  db: Db,
  kind: "house" | "user",
  sinceTs: number | null,
  isRanked: (s: ForecasterStats) => boolean,
) {
  const fs = await db.select().from(forecasters).where(eq(forecasters.kind, kind));
  const ids = fs.map((f) => f.address);
  const [rows, k, pc] = await Promise.all([
    ids.length ? scoredRows(db, ids, sinceTs) : Promise.resolve([]),
    houseCount(db),
    postCounts(db, ids),
  ]);
  const byF = new Map<string, ScoredRow[]>();
  for (const r of rows) byF.set(r.forecaster, [...(byF.get(r.forecaster) ?? []), asScored(r)]);
  return fs
    .map((f) => toStats(f, byF.get(f.address) ?? [], pc.get(f.address) ?? 0, k))
    .filter(isRanked)
    .sort((a, b) => b.scoreSumE8 - a.scoreSumE8 || b.rooms - a.rooms);
}

/**
 * Outside wallets that pass the sybil filter (api.md): not house, not owner, and none of their
 * relayed calls came from an IP that sent calls for more than `sybilWalletsPerIp` wallets in the
 * same UTC day, and not a wallet our own checks used (deployments `testWallets`). relay_log keeps salted hashes, so the wallet is hashed the same way here.
 */
function outsideFilter(salt: string | null): SQL {
  const tests = current.testWallets ?? [];
  const own = tests.length
    ? sql`f.outside and f.authority not in (${sql.join(
        tests.map((w) => sql`${w}`),
        sql`, `,
      )})`
    : sql`f.outside`;
  if (!salt) return own;
  return sql`${own} and encode(sha256(convert_to(${salt} || ':' || f.authority, 'UTF8')), 'hex') not in (
    select r.authority_hash from relay_log r join (
      select ip_hash, ts / 86400 as d from relay_log where status = 'sent'
      group by 1, 2 having count(distinct authority_hash) > ${relayer.sybilWalletsPerIp}
    ) crowded on crowded.ip_hash = r.ip_hash and crowded.d = r.ts / 86400
    where r.status = 'sent')`;
}

export async function stats(db: Db, now: number, relaySalt: string | null = null): Promise<Stats> {
  const outside = outsideFilter(relaySalt);
  const [row] = await db.execute<{
    outside_wallets: number;
    outside_calls: number;
    rooms_scored: number;
    rooms_open: number;
    posts: number;
    house_posts_scored: number;
    ticks: number;
    control_mean: number | null;
  }>(sql`
    select
      (select count(distinct p.forecaster)::int from posts p join forecasters f on f.address = p.forecaster
         where ${outside} and p.room <> ${SMOKE}) as outside_wallets,
      (select count(*)::int from posts p join forecasters f on f.address = p.forecaster
         where ${outside} and p.room <> ${SMOKE}) as outside_calls,
      (select count(distinct room)::int from forecaster_rooms where scored and room <> ${SMOKE}) as rooms_scored,
      (select count(*)::int from rooms where status = 'open' and close_ts > ${now} and address <> ${SMOKE}) as rooms_open,
      (select count(*)::int from posts where room <> ${SMOKE}) as posts,
      (select count(*)::int from posts p join forecasters f on f.address = p.forecaster
         join forecaster_rooms fr on fr.room = p.room and fr.forecaster = p.forecaster
         where f.kind = 'house' and fr.scored and p.room <> ${SMOKE}) as house_posts_scored,
      (select count(*)::int from ticks where room <> ${SMOKE}) as ticks,
      (select avg(fr.s)::float8 from forecaster_rooms fr join rooms r on r.address = fr.room
         join forecasters f on f.address = fr.forecaster
         where fr.scored and r.kind = 'control' and f.kind = 'house') as control_mean`);
  return {
    asOf: now,
    outsideWallets: row?.outside_wallets ?? 0,
    outsideCalls: row?.outside_calls ?? 0,
    roomsScored: row?.rooms_scored ?? 0,
    roomsOpen: row?.rooms_open ?? 0,
    posts: row?.posts ?? 0,
    housePostsScored: row?.house_posts_scored ?? 0,
    ticks: row?.ticks ?? 0,
    controlMeanE8: row?.control_mean ?? null,
    programId: current.programs.noyna ?? null,
    cluster: current.cluster,
  };
}

export async function health(db: Db, now: number) {
  const [row] = await db.execute<{
    last_tick: number | null;
    last_resolve: number | null;
    slot: number | null;
  }>(sql`
    select (select max(ts) from ticks)::int8 as last_tick,
           (select max(resolved_ts) from rooms)::int8 as last_resolve,
           (select slot from cursor where name = 'program')::int8 as slot`);
  const age = (t: unknown) => (t === null || t === undefined ? null : now - Number(t));
  return {
    slot: row?.slot === null || row?.slot === undefined ? null : Number(row.slot),
    lastTickAgeS: age(row?.last_tick),
    lastResolveAgeS: age(row?.last_resolve),
  };
}

export async function tickAt(db: Db, room: string, ts: number) {
  const [t] = await db
    .select()
    .from(ticks)
    .where(and(eq(ticks.room, room), eq(ticks.ts, ts)));
  return t ? { room: t.room, ts: t.ts, mBps: t.mBps, sourceHash: t.sourceHash, tx: t.tx } : null;
}

export async function postAt(db: Db, tx: string, ix: number) {
  const [p] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.tx, tx), eq(posts.ix, ix)));
  if (!p) return null;
  const who = await names(db, [p.forecaster]);
  return toPost(p, who.get(p.forecaster)?.name ?? null, null);
}
