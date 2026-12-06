// Postgres tables (docs/spec/api.md). Postgres is a cache of the chain: apps/indexer can rebuild
// every row from program events plus the quote and snapshot files the services archived.
// Times are unix seconds, probabilities basis points, scores S x 1e8 (as on chain).
import {
  bigint,
  boolean,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const n64 = (name: string) => bigint(name, { mode: "number" });

export const rooms = pgTable(
  "rooms",
  {
    address: text("address").primaryKey(),
    worldMarket: text("world_market").notNull(),
    kind: text("kind", { enum: ["main", "control"] }).notNull(),
    priceSource: text("price_source", { enum: ["kalshi", "pyth"] }).notNull(),
    sourceRef: text("source_ref").notNull(),
    status: text("status", { enum: ["open", "closed", "resolved", "void"] }).notNull(),
    openTs: n64("open_ts").notNull(),
    lockTs: n64("lock_ts").notNull(),
    closeTs: n64("close_ts").notNull(),
    firstM: integer("first_m").notNull(),
    lastM: integer("last_m").notNull(),
    lastMTs: n64("last_m_ts").notNull(),
    outcomeBps: integer("outcome_bps"),
    resolvedSlot: n64("resolved_slot"),
    resolvedTs: n64("resolved_ts"),
    snapshotHash: text("snapshot_hash"),
    voided: boolean("voided").notNull().default(false),
    title: text("title"),
    imageUrl: text("image_url"),
    eventTicker: text("event_ticker"),
    category: text("category"),
    createdSlot: n64("created_slot").notNull(),
    createdTx: text("created_tx").notNull(),
  },
  (t) => [index("rooms_status_lock").on(t.status, t.lockTs)],
);

export const ticks = pgTable(
  "ticks",
  {
    room: text("room").notNull(),
    ts: n64("ts").notNull(),
    mBps: integer("m_bps").notNull(),
    sourceHash: text("source_hash").notNull(),
    tx: text("tx").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.ts] })],
);

export const posts = pgTable(
  "posts",
  {
    tx: text("tx").notNull(),
    ix: integer("ix").notNull(),
    room: text("room").notNull(),
    forecaster: text("forecaster").notNull(),
    authority: text("authority").notNull(),
    kind: text("kind", { enum: ["house", "user"] }).notNull(),
    via: text("via", { enum: ["direct", "signed"] }).notNull(),
    ts: n64("ts").notNull(),
    postIndex: integer("post_index").notNull(),
    pRaw: integer("p_raw").notNull(),
    qBps: integer("q_bps").notNull(),
    qPrev: integer("q_prev").notNull(),
    mBps: integer("m_bps").notNull(),
    mTs: n64("m_ts").notNull(),
    claim: text("claim").notNull(),
    nonce: text("nonce").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tx, t.ix] }), index("posts_room_ts").on(t.room, t.ts)],
);

export const forecasters = pgTable("forecasters", {
  address: text("address").primaryKey(),
  authority: text("authority").notNull(),
  kind: text("kind", { enum: ["house", "user"] }).notNull(),
  name: text("name"),
  rooms: integer("rooms").notNull().default(0),
  roomsPosted: integer("rooms_posted").notNull().default(0),
  roomsRight: integer("rooms_right").notNull().default(0),
  posts: integer("posts").notNull().default(0),
  scoreSum: n64("score_sum").notNull().default(0),
  firstSeen: n64("first_seen").notNull(),
  /** Not a house, not an owner key, passes the sybil filter: counts in "outside" numbers. */
  outside: boolean("outside").notNull().default(false),
});

export const forecasterRooms = pgTable(
  "forecaster_rooms",
  {
    room: text("room").notNull(),
    forecaster: text("forecaster").notNull(),
    joinedTs: n64("joined_ts").notNull(),
    late: boolean("late").notNull().default(false),
    posted: boolean("posted").notNull().default(false),
    postCount: integer("post_count").notNull().default(0),
    lastQ: integer("last_q"),
    s: n64("s"),
    right: boolean("right"),
    d1: n64("d1"),
    d2: n64("d2"),
    t: n64("t"),
    scored: boolean("scored").notNull().default(false),
    /** e-value of the room's log-score difference (scoring.md "Significance"); null until scored. */
    eRoom: doublePrecision("e_room"),
  },
  (t) => [primaryKey({ columns: [t.room, t.forecaster] }), index("fr_forecaster").on(t.forecaster)],
);

export const quotes = pgTable("quotes", {
  sourceHash: text("source_hash").primaryKey(),
  room: text("room").notNull(),
  fetchedAt: n64("fetched_at"),
  source: text("source"),
  raw: jsonb("raw").notNull(),
});

export const worldSnapshots = pgTable("world_snapshots", {
  snapshotHash: text("snapshot_hash").primaryKey(),
  room: text("room").notNull(),
  worldMarket: text("world_market").notNull(),
  slot: n64("slot"),
  raw: bytea("raw"),
  /** Set when the outcome came from World's resolve transaction instead of the account bytes. */
  resolveTx: jsonb("resolve_tx"),
});

/** Last processed program signature, so a restart backfills only what it missed. */
export const cursors = pgTable("cursor", {
  name: text("name").primaryKey(),
  signature: text("signature").notNull(),
  slot: n64("slot").notNull(),
});

/**
 * Every Your Call the relayer handled (docs/spec/api.md). The one table the chain cannot rebuild:
 * it holds the off-chain limits. Wallets and IPs are salted sha256 hashes, never raw.
 * status: "sent" (on chain), "failed" (sent, the program refused it), "rejected" (refused before sending).
 */
export const relayLog = pgTable(
  "relay_log",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    authorityHash: text("authority_hash").notNull(),
    room: text("room").notNull(),
    ts: n64("ts").notNull(),
    status: text("status", { enum: ["sent", "failed", "rejected"] }).notNull(),
    error: text("error"),
    feeLamports: integer("fee_lamports").notNull().default(0),
    ipHash: text("ip_hash").notNull(),
    signature: text("signature"),
  },
  (t) => [index("relay_authority_ts").on(t.authorityHash, t.ts), index("relay_ip_ts").on(t.ipHash, t.ts)],
);

/**
 * Telegram chats that started the bot (apps/bot). Like relay_log, the chain cannot rebuild it.
 * daily: the morning results; alerts: opt-in gap alerts; paused: /pause, nothing is sent.
 */
export const tgSubs = pgTable("tg_subs", {
  chatId: n64("chat_id").primaryKey(),
  daily: boolean("daily").notNull().default(true),
  alerts: boolean("alerts").notNull().default(false),
  paused: boolean("paused").notNull().default(false),
  createdAt: n64("created_at").notNull(),
});

/** Every gap alert the bot sent, for the daily cap, the cooldown and one alert per room. */
export const tgAlerts = pgTable(
  "tg_alerts",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    room: text("room").notNull(),
    ts: n64("ts").notNull(),
    gapBps: integer("gap_bps").notNull(),
    thresholdBps: integer("threshold_bps").notNull(),
    chats: integer("chats").notNull(),
  },
  (t) => [index("tg_alerts_ts").on(t.ts), index("tg_alerts_room").on(t.room)],
);

/** Small bot state: the Telegram update offset and the last day the results went out. */
export const botState = pgTable("bot_state", {
  name: text("name").primaryKey(),
  value: text("value").notNull(),
});
