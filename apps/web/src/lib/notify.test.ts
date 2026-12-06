import { describe, expect, it } from "vitest";
import type { Room } from "./api";
import { diffRooms, gapEvent } from "./notify";

const A = "AF5wf7NTfk8CWTtafdbCwrfi2DrNgabpdtLK1tUMJdaK";
const room = (over: Partial<Room> = {}): Room =>
  ({
    address: A,
    status: "open",
    market: { title: "ETH Up 13:00" },
    openTs: 0,
    lockTs: 2700,
    closeTs: 3600,
    posts: 2,
    outcomeBps: null,
    ...over,
  }) as unknown as Room;
const snap = (at: number, r: Room) => ({ at, rooms: new Map([[r.address, r]]) });
const watched = new Set([A]);

describe("diffRooms", () => {
  it("says nothing about rooms nobody follows, or on first sight", () => {
    expect(diffRooms(snap(0, room()), [room({ posts: 5 })], 10, new Set())).toEqual([]);
    expect(diffRooms({ at: 0, rooms: new Map() }, [room({ posts: 5 })], 10, watched)).toEqual([]);
  });

  it("notes new calls without a toast", () => {
    const [e] = diffRooms(snap(0, room()), [room({ posts: 4 })], 10, watched);
    expect(e).toMatchObject({ kind: "calls", text: "2 new calls", toast: false });
  });

  it("toasts a result once it comes in", () => {
    const e = diffRooms(
      snap(0, room({ status: "closed" })),
      [room({ status: "resolved", outcomeBps: 10_000 })],
      10,
      watched,
    );
    expect(e[0]).toMatchObject({ kind: "resolve", key: `resolve:${A}`, toast: true });
  });

  it("toasts the lock 5 minutes ahead, only when it crosses", () => {
    const crossing = diffRooms(snap(2300, room()), [room()], 2420, watched);
    expect(crossing[0]).toMatchObject({ kind: "lockSoon", toast: true });
    expect(diffRooms(snap(2420, room()), [room()], 2450, watched)).toEqual([]);
  });

  it("uses the bot's gap rule", () => {
    const r = {
      address: A,
      title: "T",
      lockTs: 2700,
      marketBps: 4000,
      marketTs: 100,
      agentQs: [6000, 6100, 5900],
    };
    expect(gapEvent(r, 120)).toMatchObject({ kind: "gap", key: `gap:${A}:above` });
    expect(gapEvent({ ...r, agentQs: [4100, 4000, 3900] }, 120)).toBeNull();
  });
});
