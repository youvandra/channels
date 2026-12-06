import { describe, expect, it } from "vitest";
import {
  agentsLine,
  agentsNow,
  agoText,
  gapPts,
  gapText,
  grid,
  marketLine,
  type PostIn,
  sample,
  slotOf,
  verdict,
} from "./series";

const post = (ts: number, forecaster: string, qBps: number, kind: "house" | "user" = "house"): PostIn => ({
  ts,
  forecaster,
  kind,
  qBps,
  mBps: 5000,
});

describe("agents line", () => {
  it("averages each house agent's latest call and leaves out users", () => {
    const line = agentsLine([
      post(30, "B", 7000),
      post(10, "A", 6000),
      post(20, "u", 9000, "user"),
      post(40, "A", 4000),
    ]);
    expect(line).toEqual([
      { ts: 10, bps: 6000 },
      { ts: 30, bps: 6500 },
      { ts: 40, bps: 5500 },
    ]);
    expect(agentsNow([post(10, "u", 9000, "user")])).toBeNull();
  });

  it("keeps one point per second", () => {
    expect(agentsLine([post(10, "A", 6000), post(10, "B", 4000)])).toEqual([{ ts: 10, bps: 5000 }]);
    expect(
      marketLine([
        { ts: 5, mBps: 1 },
        { ts: 5, mBps: 2 },
        { ts: 1, mBps: 3 },
      ]),
    ).toEqual([
      { ts: 1, bps: 3 },
      { ts: 5, bps: 2 },
    ]);
  });
});

describe("words", () => {
  it("writes the gap with a real minus sign", () => {
    expect(gapText(gapPts(6400, 5500))).toBe("+9 pts");
    expect(gapText(gapPts(5000, 5440))).toBe("−4 pts");
    expect(gapText(0)).toBe("0 pts");
  });

  it("judges a call against the market price of its moment", () => {
    expect(verdict(7000, 5500, 10_000)).toBe("closer");
    expect(verdict(4000, 5500, 10_000)).toBe("further");
    expect(verdict(3000, 7000, 5000)).toBe("same");
  });

  it("says how long ago", () => {
    expect(agoText(4.4)).toBe("4 s");
    expect(agoText(185)).toBe("3 min");
    expect(agoText(7300)).toBe("2 h");
  });
});

describe("chart grid", () => {
  it("samples every series on one minute grid", () => {
    const slots = grid(1000, 1200);
    expect(slots).toEqual([1000, 1060, 1120, 1180]);
    expect(slotOf(1119, 1000)).toBe(1060);
    const pts = [
      { ts: 1010, bps: 4000 },
      { ts: 1050, bps: 5000 },
      { ts: 1130, bps: 6000 },
    ];
    expect(sample(pts, slots, 1150)).toEqual([50, 50, 60, null]);
    expect(sample([{ ts: 1100, bps: 1000 }], slots, 2000)).toEqual([null, 10, 10, 10]);
  });
});
