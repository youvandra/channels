import { RoomStatus } from "@app/sdk";
import { WORLD_LAYOUT } from "@app/venues";
import { describe, expect, it } from "vitest";
import type { Candidate } from "./discover";
import { type CallState, outcomeOf, plan } from "./lifecycle";
import { retried } from "./loop";
import type { RoomEntry } from "./registry";
import { mainBudget, rolloverControl, rotationAsset } from "./rooms";

const call = (key: string, scored = false): CallState => ({
  key,
  forecaster: `f-${key}`,
  scored,
  payer: "P",
});
const room = (status: number, forecasters = 0, scored = 0) => ({
  status,
  lockTs: 1_000,
  forecasters,
  scored,
});
const kinds = (steps: ReturnType<typeof plan>) =>
  steps.map((s) => ("call" in s ? `${s.kind}:${s.call.key}` : s.kind));

describe("crank plan", () => {
  it("finalizes an open room only from its lock", () => {
    expect(plan(room(RoomStatus.Open), [], 999)).toEqual([]);
    expect(kinds(plan(room(RoomStatus.Open), [], 1_000))).toEqual(["finalize"]);
  });

  it("waits on a closed room for the resolver", () => {
    expect(plan(room(RoomStatus.Closed, 2), [call("a"), call("b")], 5_000)).toEqual([]);
  });

  it("scores, returns each call's rent, then the room's", () => {
    const steps = plan(room(RoomStatus.Resolved, 2), [call("a"), call("b")], 5_000);
    expect(kinds(steps)).toEqual(["score:a", "closeCall:a", "score:b", "closeCall:b", "closeRoom"]);
  });

  it("picks up where an earlier round stopped", () => {
    // a was scored and closed already; b was scored but not closed.
    const steps = plan(room(RoomStatus.Resolved, 2, 2), [call("b", true)], 5_000);
    expect(kinds(steps)).toEqual(["closeCall:b", "closeRoom"]);
  });

  it("closes an empty resolved room at once", () => {
    expect(kinds(plan(room(RoomStatus.Resolved), [], 5_000))).toEqual(["closeRoom"]);
  });

  it("releases calls on a void room before closing it", () => {
    const steps = plan(room(RoomStatus.Void, 2), [call("a"), call("b")], 5_000);
    expect(kinds(steps)).toEqual(["closeCall:a", "closeCall:b", "closeRoom"]);
  });

  it("keeps the room when calls are missing from the listing", () => {
    expect(kinds(plan(room(RoomStatus.Resolved, 3), [call("a")], 5_000))).toEqual(["score:a", "closeCall:a"]);
  });
});

function worldBytes(resolved: boolean, payout: number): Uint8Array {
  const b = Buffer.alloc(320);
  Buffer.from("dbbed53700e3c69a", "hex").copy(b, 0);
  b.writeUInt16LE(payout, WORLD_LAYOUT.payoutBps);
  b[WORLD_LAYOUT.resolved] = resolved ? 1 : 0;
  return b;
}

describe("resolver outcome", () => {
  it("is null until World resolves, then the YES payout", () => {
    expect(outcomeOf(worldBytes(false, 0), "W")).toBeNull();
    expect(outcomeOf(worldBytes(true, 10_000), "W")).toBe(10_000);
    expect(outcomeOf(worldBytes(true, 0), "W")).toBe(0);
  });

  it("refuses foreign accounts and impossible payouts", () => {
    expect(() => outcomeOf(new Uint8Array(320), "W")).toThrow(/not a World market/);
    expect(() => outcomeOf(worldBytes(true, 10_001), "W")).toThrow(/out of range/);
  });
});

const control = (asset: "BTC" | "ETH" | "SOL", openTs: number): Candidate => ({
  worldMarket: `${asset}${openTs}`,
  title: asset,
  kind: 0,
  openTs,
  closeTs: openTs + 3_600,
  firstM: 5_000,
  source: { type: "spot", asset, windowStartS: openTs, windowEndS: openTs + 3_600 },
  sourceRef: asset,
});

describe("rollover", () => {
  const h = 489_999 * 3_600; // an hour boundary; hour index 489999 ≡ 0 (mod 3) → BTC
  it("rotates the control asset by UTC hour", () => {
    expect([0, 1, 2, 3].map((i) => rotationAsset(h + i * 3_600))).toEqual(["BTC", "ETH", "SOL", "BTC"]);
  });

  it("takes one room per hour, up to 90 min ahead", () => {
    const all = [0, 1, 2].flatMap((i) =>
      (["BTC", "ETH", "SOL"] as const).map((a) => control(a, h + i * 3_600)),
    );
    const picked = rolloverControl(all, h - 600).map((c) => c.worldMarket);
    expect(picked).toEqual([`BTC${h}`, `ETH${h + 3_600}`]);
  });

  it("keeps main rooms within the rolling daily budget", () => {
    const now = 1_000_000;
    const main = (createdAt: number): RoomEntry => ({
      room: `r${createdAt}`,
      worldMarket: "W",
      title: "t",
      kind: 1,
      openTs: 0,
      lockTs: 0,
      closeTs: 0,
      source: { type: "kalshi", ticker: "K" },
      createdAt,
    });
    expect(mainBudget([], now)).toBe(2);
    expect(
      mainBudget(
        Array.from({ length: 24 }, () => main(now - 100)),
        now,
      ),
    ).toBe(1);
    expect(
      mainBudget(
        Array.from({ length: 25 }, () => main(now - 100)),
        now,
      ),
    ).toBe(0);
    expect(
      mainBudget(
        Array.from({ length: 25 }, () => main(now - 90_000)),
        now,
      ),
    ).toBe(2);
  });
});

describe("retried", () => {
  it("returns after a transient failure and gives up after the last try", async () => {
    let n = 0;
    const flaky = async () => {
      n++;
      if (n < 2) throw new Error("socket closed");
      return "ok";
    };
    expect(await retried(flaky, 3)).toBe("ok");
    await expect(retried(async () => Promise.reject(new Error("down")), 1)).rejects.toThrow("down");
  });
});
