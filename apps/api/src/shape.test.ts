import { describe, expect, it } from "vitest";
import {
  type ForecasterRow,
  type RoomRow,
  ranked,
  roomStatus,
  type ScoredRow,
  toRoom,
  toStats,
  tradeLinksFor,
  worldUrl,
} from "./shape";

const room: RoomRow = {
  address: "room1",
  worldMarket: "market1",
  kind: "main",
  priceSource: "kalshi",
  sourceRef: "KXNHLSPREAD-26DEC05DETBOS-DET3",
  status: "open",
  openTs: 1000,
  lockTs: 2000,
  closeTs: 3000,
  firstM: 5000,
  lastM: 5200,
  lastMTs: 1990,
  outcomeBps: null,
  resolvedSlot: null,
  resolvedTs: null,
  snapshotHash: null,
  voided: false,
  title: null,
  imageUrl: null,
  eventTicker: "KXNHLGAME-26DEC05DETBOS",
  category: "NHL",
  createdSlot: 1,
  createdTx: "tx1",
};

const forecaster: ForecasterRow = {
  address: "f1",
  authority: "a1",
  kind: "user",
  name: null,
  rooms: 0,
  roomsPosted: 0,
  roomsRight: 0,
  posts: 0,
  scoreSum: 0,
  firstSeen: 0,
  outside: true,
};

function scored(kind: ScoredRow["kind"], openTs: number, s: number, right = true): ScoredRow {
  return { kind, openTs, lockTs: openTs + 100, s, posted: true, right, eRoom: 1.5 };
}

describe("tradeLinksFor", () => {
  it("hides links for an unknown country", () => {
    expect(tradeLinksFor(undefined)).toBe(false);
    expect(tradeLinksFor("")).toBe(false);
  });

  it("hides links for geofenced countries in any case", () => {
    expect(tradeLinksFor("US")).toBe(false);
    expect(tradeLinksFor("id")).toBe(false);
  });

  it("shows links elsewhere", () => {
    expect(tradeLinksFor("SG")).toBe(true);
  });
});

describe("worldUrl", () => {
  it("links the event page when there is a ticker", () => {
    expect(worldUrl(room)).toBe("https://world.xyz/event/KXNHLGAME-26DEC05DETBOS");
  });

  it("falls back to the category page, crypto when none", () => {
    expect(worldUrl({ eventTicker: null, category: "Crypto" })).toBe("https://world.xyz/markets/crypto");
    expect(worldUrl({ eventTicker: null, category: null })).toBe("https://world.xyz/markets/crypto");
  });
});

describe("roomStatus", () => {
  it("reports an open room past close as closed", () => {
    expect(roomStatus(room, 2999)).toBe("open");
    expect(roomStatus(room, 3000)).toBe("closed");
  });

  it("keeps any other chain status", () => {
    expect(roomStatus({ status: "resolved", closeTs: 3000 }, 9999)).toBe("resolved");
  });
});

describe("toRoom", () => {
  it("fills defaults for a room without metadata", () => {
    const r = toRoom(room, { forecasters: 2, posts: 3 }, 1500, true);
    expect(r.market.title).toBe("World market");
    expect(r.market.category).toBe("NHL");
    expect(r.marketPriceBps).toBe(5200);
    expect(r.forecasters).toBe(2);
    expect(r.tradeLinks).toBe(true);
  });
});

describe("toStats", () => {
  it("keeps control rooms out of the main score", () => {
    const rows = [scored("main", 0, 100), scored("main", 1000, 300, false), scored("control", 2000, -50)];
    const s = toStats(forecaster, rows, 4, 4);
    expect(s.rooms).toBe(2);
    expect(s.roomsRight).toBe(1);
    expect(s.scoreSumE8).toBe(400);
    expect(s.meanE8).toBe(200);
    expect(s.controlMeanE8).toBe(-50);
    expect(s.effectiveWindows).toBe(2);
    expect(s.label).toBe("insufficient");
  });

  it("has no control mean without control rooms", () => {
    expect(toStats(forecaster, [], 0, 4).controlMeanE8).toBeNull();
  });
});

describe("ranked", () => {
  it("ranks houses always and users after 20 rooms", () => {
    const base = toStats(forecaster, [], 0, 4);
    expect(ranked(base)).toBe(false);
    expect(ranked({ ...base, kind: "house" })).toBe(true);
    expect(ranked({ ...base, rooms: 20 })).toBe(true);
  });
});
