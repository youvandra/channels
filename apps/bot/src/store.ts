// The bot's reads and writes. Reads the indexer's tables; writes only tg_subs, tg_alerts, bot_state.
import { current } from "@app/config/deployments";
import { botState, type Db, forecasterRooms, forecasters, posts, rooms, tgAlerts, tgSubs } from "@app/db";
import { and, desc, eq, gt, gte, inArray, lt, ne, sql } from "drizzle-orm";
import type { AlertRoom, DayResults } from "./rules";

const SMOKE = current.smoke?.room ?? "";

export async function getState(db: Db, name: string): Promise<string | null> {
  const [row] = await db.select({ value: botState.value }).from(botState).where(eq(botState.name, name));
  return row?.value ?? null;
}

export async function setState(db: Db, name: string, value: string): Promise<void> {
  await db
    .insert(botState)
    .values({ name, value })
    .onConflictDoUpdate({ target: botState.name, set: { value } });
}

export async function upsertSub(
  db: Db,
  chatId: number,
  set: Partial<typeof tgSubs.$inferInsert>,
  now: number,
) {
  await db
    .insert(tgSubs)
    .values({ chatId, createdAt: now, ...set })
    .onConflictDoUpdate({ target: tgSubs.chatId, set });
}

export async function dropSub(db: Db, chatId: number): Promise<void> {
  await db.delete(tgSubs).where(eq(tgSubs.chatId, chatId));
}

export async function chats(db: Db, want: "daily" | "alerts"): Promise<number[]> {
  const rows = await db
    .select({ id: tgSubs.chatId })
    .from(tgSubs)
    .where(and(eq(tgSubs.paused, false), eq(want === "daily" ? tgSubs.daily : tgSubs.alerts, true)));
  return rows.map((r) => r.id);
}

/** Alerts sent in the last 24 h (for the cap and cooldown) and every room ever alerted. */
export async function sentAlerts(db: Db, now: number): Promise<{ ts: number[]; rooms: Set<string> }> {
  const recent = await db
    .select({ ts: tgAlerts.ts })
    .from(tgAlerts)
    .where(gte(tgAlerts.ts, now - 86_400));
  const all = await db.selectDistinct({ room: tgAlerts.room }).from(tgAlerts);
  return { ts: recent.map((r) => r.ts), rooms: new Set(all.map((r) => r.room)) };
}

export async function logAlert(db: Db, row: typeof tgAlerts.$inferInsert): Promise<void> {
  await db.insert(tgAlerts).values(row);
}

type OpenRoom = AlertRoom & { agentsBps: number | null };

/** Rooms taking calls, with the market price and each house agent's latest call. */
export async function openRooms(db: Db, now: number): Promise<OpenRoom[]> {
  const open = await db
    .select({
      address: rooms.address,
      title: rooms.title,
      lockTs: rooms.lockTs,
      marketBps: rooms.lastM,
      marketTs: rooms.lastMTs,
    })
    .from(rooms)
    .where(and(eq(rooms.status, "open"), gt(rooms.lockTs, now), ne(rooms.address, SMOKE)));
  if (!open.length) return [];
  const latest = await db
    .selectDistinctOn([posts.room, posts.forecaster], { room: posts.room, q: posts.qBps })
    .from(posts)
    .where(
      and(
        inArray(
          posts.room,
          open.map((r) => r.address),
        ),
        eq(posts.kind, "house"),
      ),
    )
    .orderBy(posts.room, posts.forecaster, desc(posts.ts), desc(posts.postIndex));
  const qs = new Map<string, number[]>();
  for (const r of latest) qs.set(r.room, [...(qs.get(r.room) ?? []), r.q]);
  return open.map((r) => {
    const agentQs = qs.get(r.address) ?? [];
    return {
      ...r,
      title: r.title ?? r.address,
      agentQs,
      agentsBps: agentQs.length ? Math.round(agentQs.reduce((a, b) => a + b, 0) / agentQs.length) : null,
    };
  });
}

/** Rooms that closed in [from, to): how they ended, each house agent's record, outside people's calls. */
export async function dayResults(db: Db, day: string, from: number, to: number): Promise<DayResults> {
  const inDay = and(gte(rooms.closeTs, from), lt(rooms.closeTs, to), ne(rooms.address, SMOKE));
  const ended = await db
    .select({ status: rooms.status, n: sql<number>`count(*)::int` })
    .from(rooms)
    .where(and(inDay, inArray(rooms.status, ["resolved", "void"])))
    .groupBy(rooms.status);
  const agents = await db
    .select({
      name: forecasters.name,
      address: forecasters.address,
      rooms: sql<number>`count(*)::int`,
      right: sql<number>`count(*) filter (where ${forecasterRooms.right})::int`,
      sE8: sql<number>`coalesce(sum(${forecasterRooms.s}), 0)::float8`,
    })
    .from(forecasterRooms)
    .innerJoin(forecasters, eq(forecasters.address, forecasterRooms.forecaster))
    .innerJoin(rooms, eq(rooms.address, forecasterRooms.room))
    .where(and(inDay, eq(forecasterRooms.scored, true), eq(forecasters.kind, "house")))
    .groupBy(forecasters.address, forecasters.name);
  const [people] = await db
    .select({
      calls: sql<number>`count(*)::int`,
      wallets: sql<number>`count(distinct ${posts.authority})::int`,
    })
    .from(posts)
    .innerJoin(forecasters, eq(forecasters.address, posts.forecaster))
    .where(and(eq(posts.kind, "user"), eq(forecasters.outside, true), gte(posts.ts, from), lt(posts.ts, to)));
  return {
    day,
    resolved: ended.find((r) => r.status === "resolved")?.n ?? 0,
    voided: ended.find((r) => r.status === "void")?.n ?? 0,
    agents: agents.map((a) => ({
      name: a.name ?? a.address.slice(0, 6),
      rooms: a.rooms,
      right: a.right,
      sE8: a.sE8,
    })),
    userCalls: people?.calls ?? 0,
    userWallets: people?.wallets ?? 0,
  };
}
