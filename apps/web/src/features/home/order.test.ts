import { describe, expect, it } from "vitest";
import { absGap, byGap } from "./order";

const r = (address: string, agentsBps: number | null, marketPriceBps: number, lockTs = 100) => ({
  address,
  agentsBps,
  marketPriceBps,
  lockTs,
});

describe("rooms by gap", () => {
  it("measures the gap either way", () => {
    expect(absGap(r("a", 6000, 5000))).toBe(1000);
    expect(absGap(r("a", 4000, 5000))).toBe(1000);
    expect(absGap(r("a", null, 5000))).toBeNull();
  });

  it("puts the widest gap first, either sign", () => {
    const out = byGap([r("small", 5100, 5000), r("wide-down", 3000, 5000), r("mid-up", 5600, 5000)]);
    expect(out.map((x) => x.address)).toEqual(["wide-down", "mid-up", "small"]);
  });

  it("puts rooms with no agent call last, soonest lock first", () => {
    const out = byGap([
      r("none-late", null, 5000, 300),
      r("zero", 5000, 5000),
      r("none-soon", null, 5000, 200),
    ]);
    expect(out.map((x) => x.address)).toEqual(["zero", "none-soon", "none-late"]);
  });

  it("breaks equal gaps by lock time", () => {
    const out = byGap([r("later", 6000, 5000, 200), r("sooner", 4000, 5000, 100)]);
    expect(out.map((x) => x.address)).toEqual(["sooner", "later"]);
  });
});
