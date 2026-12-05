// Fixtures are real devnet transactions (getTransaction, encoding "json"), one per event.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type EventTx, eventsIn } from "./events";

const PROGRAM = "2hS93vukvd93iA13Ve9VtL2Vd1JMQk7oaCy3Ki8pomnD";
const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as EventTx;

describe("eventsIn", () => {
  it("reads a PostEvent with its claim", () => {
    const [e, ...rest] = eventsIn(fixture("PostEvent"), PROGRAM);
    expect(rest).toHaveLength(0);
    expect(e?.name).toBe("postEvent");
    if (e?.name !== "postEvent") return;
    expect(e.data.room.toBase58()).toBe("7CQqRyMZGEw8zRPPQ2XgPoETspVyhMq611U7N6Q5TzZ9");
    expect(e.data.authority.toBase58()).toBe("EZLduWH8Xc4SR5ZdVzVd8FkTvZWsfE45QDEZFfmvYzRC");
    expect([e.data.q, e.data.qPrev, e.data.m, e.data.postIndex]).toEqual([3500, 4000, 9999, 1]);
    expect(e.data.claim).toBe("momentum down");
    expect(e.ix).toBe(0);
  });

  it("reads a ScoreEvent with a negative score", () => {
    const [e] = eventsIn(fixture("ScoreEvent"), PROGRAM);
    if (e?.name !== "scoreEvent") throw new Error(`got ${e?.name}`);
    expect(e.data.s.toNumber()).toBe(-38278790);
    expect(e.data.right).toBe(false);
    expect(e.data.outcomeBps).toBe(10000);
  });

  it("reads RoomCreated, PriceEvent, EnrollEvent and ResolveEvent", () => {
    const names = ["RoomCreated", "PriceEvent", "EnrollEvent", "ResolveEvent"].map(
      (f) => eventsIn(fixture(f), PROGRAM)[0]?.name,
    );
    expect(names).toEqual(["roomCreated", "priceEvent", "enrollEvent", "resolveEvent"]);
    const [room] = eventsIn(fixture("RoomCreated"), PROGRAM);
    if (room?.name !== "roomCreated") throw new Error("no room");
    expect(room.data.sourceRef).toBe("spot:BTC-USD");
  });

  it("ignores events another program wrote and failed transactions", () => {
    expect(eventsIn(fixture("PostEvent"), "11111111111111111111111111111111")).toEqual([]);
    const failed = fixture("PostEvent");
    if (failed.meta) failed.meta.err = { InstructionError: [0, "Custom"] };
    expect(eventsIn(failed, PROGRAM)).toEqual([]);
    expect(eventsIn(null, PROGRAM)).toEqual([]);
  });
});
