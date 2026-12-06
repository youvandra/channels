import { describe, expect, it } from "vitest";
import type { Room } from "./api";
import { applyEvent } from "./live";

const A = "AF5wf7NTfk8CWTtafdbCwrfi2DrNgabpdtLK1tUMJdaK";
const F = "FngWX8rzPaCbsmxemRxKvaugKfJuCvNQc2g4rniaP82V";
const hash = "a".repeat(64);
const tick = (ts: number, mBps: number) => ({ room: A, ts, mBps, sourceHash: hash, tx: `t${ts}` });
const post = (ts: number, index = 0) => ({
  room: A,
  forecaster: F,
  authority: F,
  kind: "house" as const,
  name: "Quant",
  via: "direct" as const,
  ts,
  index,
  pRawBps: 6000,
  qBps: 6000,
  qPrevBps: 5000,
  mBps: 5000,
  claim: "",
  tx: `p${ts}`,
  sE8: null,
});
// A minimal room: the reducer only reads and writes the price fields.
const base = {
  room: { marketPriceBps: 5000, marketPriceTs: 100 } as unknown as Room,
  posts: [],
  ticks: [tick(100, 5000)],
  forecasters: [],
};

describe("applyEvent", () => {
  it("appends a tick and moves the room's price", () => {
    const d = applyEvent(base, "tick", tick(160, 5400));
    expect(d.ticks.map((t) => t.ts)).toEqual([100, 160]);
    expect(d.room).toMatchObject({ marketPriceBps: 5400, marketPriceTs: 160 });
  });

  it("ignores a tick or post it already has", () => {
    expect(applyEvent(base, "tick", tick(100, 5000))).toBe(base);
    const once = applyEvent(base, "post", post(120));
    expect(applyEvent(once, "post", post(120))).toBe(once);
  });

  it("keeps posts in time order", () => {
    const d = applyEvent(applyEvent(base, "post", post(200)), "post", post(150));
    expect(d.posts.map((p) => p.ts)).toEqual([150, 200]);
  });

  it("throws on a body that does not match its schema", () => {
    expect(() => applyEvent(base, "tick", { ts: "x" })).toThrow();
  });

  it("leaves unknown events alone", () => {
    expect(applyEvent(base, "heartbeat", 1)).toBe(base);
  });
});
