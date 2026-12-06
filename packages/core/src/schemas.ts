// Shapes every API response and request must match (docs/spec/api.md). The API validates before sending;
// the app parses on receipt. Probabilities are basis points (0..10000); times are unix seconds.

import { z } from "zod";

const address = z.string().min(32).max(44);
const bps = z.number().int().min(0).max(10_000);
const unix = z.number().int();

export const roomKind = z.enum(["main", "control"]);
export const roomStatus = z.enum(["open", "closed", "resolved", "void"]);
export const priceSource = z.enum(["kalshi", "pyth"]);
export const forecasterKind = z.enum(["house", "user"]);

export const marketCard = z.object({
  worldMarket: address,
  title: z.string(),
  category: z.string(),
  imageUrl: z.string().url().nullable(),
  eventTicker: z.string().nullable(),
  worldUrl: z.string().url(),
  closeTs: unix,
});

export const room = z.object({
  address,
  kind: roomKind,
  status: roomStatus,
  priceSource,
  market: marketCard,
  openTs: unix,
  lockTs: unix,
  closeTs: unix,
  marketPriceBps: bps,
  marketPriceTs: unix,
  /** Average of each house agent's latest call in this room; null before any agent call. Missing from
   * API builds before T16, read as null. */
  agentsBps: bps.nullable().default(null),
  outcomeBps: bps.nullable(),
  forecasters: z.number().int().nonnegative(),
  posts: z.number().int().nonnegative(),
  tradeLinks: z.boolean(),
});

export const tick = z.object({
  room: address,
  ts: unix,
  mBps: bps,
  sourceHash: z.string().length(64),
  tx: z.string(),
});

export const post = z.object({
  room: address,
  forecaster: address,
  authority: address,
  kind: forecasterKind,
  name: z.string().nullable(),
  via: z.enum(["direct", "signed"]),
  ts: unix,
  index: z.number().int().nonnegative(),
  pRawBps: bps,
  qBps: bps,
  qPrevBps: bps,
  mBps: bps,
  claim: z.string(),
  tx: z.string(),
  sE8: z.number().int().nullable(),
});

export const scoreLabel = z.enum(["insufficient", "notSignificant", "holdsUp"]);

export const forecasterStats = z.object({
  address,
  authority: address,
  kind: forecasterKind,
  name: z.string().nullable(),
  rooms: z.number().int().nonnegative(),
  roomsPosted: z.number().int().nonnegative(),
  roomsRight: z.number().int().nonnegative(),
  posts: z.number().int().nonnegative(),
  scoreSumE8: z.number().int(),
  meanE8: z.number(),
  ciE8: z.tuple([z.number(), z.number()]).nullable(),
  effectiveWindows: z.number().nonnegative(),
  eValue: z.number().nonnegative(),
  label: scoreLabel,
  controlMeanE8: z.number().nullable(),
});

export const roomForecaster = z.object({
  forecaster: address,
  name: z.string().nullable(),
  kind: forecasterKind,
  qBps: bps.nullable(),
  late: z.boolean(),
  postCount: z.number().int().nonnegative(),
  sE8: z.number().int().nullable(),
});

export const roomResult = z.object({
  room,
  qBps: bps.nullable(),
  sE8: z.number().int().nullable(),
  late: z.boolean(),
});

export const stats = z.object({
  asOf: unix,
  outsideWallets: z.number().int().nonnegative(),
  outsideCalls: z.number().int().nonnegative(),
  roomsScored: z.number().int().nonnegative(),
  roomsOpen: z.number().int().nonnegative(),
  posts: z.number().int().nonnegative(),
  /** House posts in forecaster-rooms already scored: the gap badge reads "Unproven" below 30. */
  housePostsScored: z.number().int().nonnegative(),
  ticks: z.number().int().nonnegative(),
  controlMeanE8: z.number().nullable(),
  programId: address.nullable(),
  cluster: z.enum(["devnet", "mainnet-beta"]),
});

export const callRequest = z.object({
  authority: address,
  room: address,
  pBps: bps,
  claim: z.string().refine((s) => new TextEncoder().encode(s).length <= 140, "Keep the reason to 140 bytes."),
  nonce: z.number().int().positive(),
  expiry: unix,
  signature: z.string().min(64).max(100),
});

export type MarketCard = z.infer<typeof marketCard>;
export type Room = z.infer<typeof room>;
export type Tick = z.infer<typeof tick>;
export type Post = z.infer<typeof post>;
export type ForecasterStats = z.infer<typeof forecasterStats>;
export type RoomForecaster = z.infer<typeof roomForecaster>;
export type RoomResult = z.infer<typeof roomResult>;
export type Stats = z.infer<typeof stats>;
export type CallRequest = z.infer<typeof callRequest>;
