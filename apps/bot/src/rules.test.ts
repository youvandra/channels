import { describe, expect, it } from "vitest";
import {
  type AlertRoom,
  alertFor,
  alertText,
  canAlert,
  dailyDue,
  dailyText,
  parseCommand,
  pickAlert,
  roomsText,
  yesterday,
} from "./rules";

const NOW = 1_796_527_000; // 2026-12-06 03:16:40 UTC
const room = (over: Partial<AlertRoom> = {}): AlertRoom => ({
  address: "8bU4JMap8Ndim5c6RaqzwMHoyXGQsn3iYn8AjLHYynMg",
  title: "BTC Up 03:00–04:00 UTC",
  lockTs: NOW + 1_800,
  marketBps: 5_000,
  marketTs: NOW - 30,
  agentQs: [6_400, 6_600, 6_500, 6_500],
  ...over,
});

describe("alertFor", () => {
  it("alerts when the gap clears fees plus two standard errors", () => {
    const a = alertFor(room(), NOW);
    // mean 6500, sd 81.6, se 40.8 -> threshold 200 + 81.6 = 282
    expect(a).toMatchObject({ agentsBps: 6_500, gapBps: 1_500, thresholdBps: 282 });
  });

  it("works below the market too", () => {
    expect(alertFor(room({ marketBps: 8_000 }), NOW)?.gapBps).toBe(-1_500);
  });

  it("stays quiet when the agents disagree with each other", () => {
    // mean 5600, sd ~3240 -> 2 se ~3240 + 200: a 600 gap is noise
    expect(alertFor(room({ agentQs: [1_000, 9_000, 3_000, 9_400] }), NOW)).toBeNull();
  });

  it("stays quiet under the fee, with one agent, after lock, or on a stale price", () => {
    expect(alertFor(room({ agentQs: [5_150, 5_150, 5_150] }), NOW)).toBeNull();
    expect(alertFor(room({ agentQs: [9_000] }), NOW)).toBeNull();
    expect(alertFor(room({ lockTs: NOW }), NOW)).toBeNull();
    expect(alertFor(room({ marketTs: NOW - 121 }), NOW)).toBeNull();
  });
});

describe("canAlert", () => {
  it("keeps 30 minutes between alerts", () => {
    expect(canAlert([], NOW)).toBe(true);
    expect(canAlert([NOW - 1_799], NOW)).toBe(false);
    expect(canAlert([NOW - 1_800], NOW)).toBe(true);
  });

  it("sends at most 3 a UTC day", () => {
    const dayStart = NOW - (NOW % 86_400);
    expect(canAlert([dayStart + 1, dayStart + 2_000, dayStart + 4_000], NOW + 20_000)).toBe(false);
    // yesterday's alerts do not count
    expect(canAlert([dayStart - 10, dayStart - 3_000, dayStart - 6_000], NOW)).toBe(true);
  });
});

describe("pickAlert", () => {
  it("takes the widest margin among rooms not alerted yet", () => {
    const a = room({ address: "A".repeat(32) });
    const b = room({ address: "B".repeat(32), marketBps: 3_000 });
    expect(pickAlert([a, b], new Set(), NOW)?.room.address).toBe(b.address);
    expect(pickAlert([a, b], new Set([b.address]), NOW)?.room.address).toBe(a.address);
    expect(pickAlert([a, b], new Set([a.address, b.address]), NOW)).toBeNull();
  });
});

describe("texts", () => {
  const site = "https://noyna.example";

  it("alert states numbers, the close time and the room link", () => {
    const a = alertFor(room(), NOW);
    if (!a) throw new Error("no alert");
    const t = alertText(a, site);
    expect(t).toContain("House agents 65% · market 50% · gap +15 pts");
    expect(t).toContain("4 agents.");
    expect(t).toContain("(3 pts)");
    expect(t).toContain("Calls close at 03:46 UTC.");
    expect(t).toContain(`${site}/app/rooms/${room().address}`);
    expect(t).toContain("not advice");
  });

  it("no banned words on any surface", () => {
    const a = alertFor(room(), NOW);
    if (!a) throw new Error("no alert");
    const all = [
      alertText(a, site),
      dailyText(
        { day: "2026-12-05", resolved: 2, voided: 0, agents: [], userCalls: 0, userWallets: 0 },
        site,
      ),
    ].join(" ");
    for (const w of [
      "brier",
      "skill",
      "bond",
      "signal",
      " win",
      " bet",
      "guaranteed",
      "beat the market",
      "alpha",
    ]) {
      expect(all.toLowerCase()).not.toContain(w);
    }
  });

  it("daily lists agents best first, with losses", () => {
    const t = dailyText(
      {
        day: "2026-12-05",
        resolved: 22,
        voided: 1,
        agents: [
          { name: "Quant", rooms: 12, right: 5, sE8: -2_000_000 },
          { name: "ChainFlow", rooms: 10, right: 7, sE8: 34_000_000 },
        ],
        userCalls: 3,
        userWallets: 1,
      },
      site,
    );
    expect(t.split("\n")).toEqual([
      "Noyna results · 2026-12-05 (UTC)",
      "22 rooms resolved, 1 void.",
      "",
      "House agents, against the market price at each call:",
      "ChainFlow: right 7 of 10 · +34 pts",
      "Quant: right 5 of 12 · −2 pts",
      "",
      "People: 3 calls from 1 wallet.",
      "Losses included. Full scoreboard:",
      `${site}/app/scores`,
    ]);
  });

  it("daily says so on an empty day", () => {
    const t = dailyText(
      { day: "2026-12-05", resolved: 0, voided: 0, agents: [], userCalls: 0, userWallets: 0 },
      site,
    );
    expect(t).toContain("No rooms resolved that day.");
  });

  it("rooms lists widest gap first", () => {
    const t = roomsText(
      [
        { address: "a", title: "A", marketBps: 5_000, agentsBps: 5_100 },
        { address: "b", title: "B", marketBps: 5_000, agentsBps: 7_000 },
        { address: "c", title: "C", marketBps: 5_000, agentsBps: null },
      ],
      site,
    );
    expect(t.indexOf("\nB\n")).toBeLessThan(t.indexOf("\nA\n"));
    expect(t).toContain("no agent call yet");
    expect(roomsText([], site)).toContain("No rooms");
  });
});

describe("daily timing", () => {
  it("is due from 01:00 UTC until sent for yesterday", () => {
    const day = NOW - (NOW % 86_400);
    expect(yesterday(day + 10).day).toBe("2026-12-05");
    expect(dailyDue(day + 3_599, null)).toBe(false);
    expect(dailyDue(day + 3_600, null)).toBe(true);
    expect(dailyDue(day + 3_600, "2026-12-05")).toBe(false);
    expect(dailyDue(day + 3_600, "2026-12-04")).toBe(true);
  });
});

describe("parseCommand", () => {
  it("reads commands with or without the bot name", () => {
    expect(parseCommand("/start")).toEqual({ kind: "start" });
    expect(parseCommand("/alerts@noyna_bot ON")).toEqual({ kind: "alerts", on: true });
    expect(parseCommand("/alerts off")).toEqual({ kind: "alerts", on: false });
    expect(parseCommand("/alerts")).toEqual({ kind: "alerts", on: null });
    expect(parseCommand("/stop")).toEqual({ kind: "pause" });
    expect(parseCommand("hello")).toEqual({ kind: "unknown" });
  });
});
