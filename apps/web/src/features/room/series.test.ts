import { describe, expect, it } from "vitest";
import {
  agentsLine,
  agentsNow,
  agoText,
  fitRange,
  gapPts,
  gapText,
  grid,
  marketLine,
  type PostIn,
  type Range,
  ranges,
  sampleMarket,
  sampleSteps,
  slotOf,
  verdict,
  visibleSpan,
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
  it("puts every series on one 15 s grid", () => {
    expect(grid(1000, 1050)).toEqual([1000, 1015, 1030, 1045]);
    expect(slotOf(1029, 1000)).toBe(1015);
  });

  it("draws the market straight between real ticks, without looking ahead", () => {
    const slots = grid(1000, 1090);
    const pts = [
      { ts: 1015, bps: 4000 },
      { ts: 1045, bps: 7000 },
    ];
    // Nothing before the first tick; on a tick, exactly its value; between ticks, the line.
    expect(sampleMarket(pts, slots, 1060)).toEqual([null, 40, 55, 70, 70, null, null]);
    // A tick after `until` has not happened yet: hold the last price instead of bending to it.
    expect(sampleMarket(pts, slots, 1030)).toEqual([null, 40, 40, null, null, null, null]);
  });

  it("steps the agents' line on the slot of the call", () => {
    const slots = grid(1000, 1060);
    const pts = [
      { ts: 1020, bps: 6000 },
      { ts: 1031, bps: 5000 },
    ];
    expect(sampleSteps(pts, slots, 1050)).toEqual([null, 60, 50, 50, null]);
  });
});

describe("chart scale", () => {
  it("fits the values with padding and a minimum span", () => {
    expect(fitRange([40, 44])).toEqual({ min: 32, max: 52 });
    expect(fitRange([10, 60])).toEqual({ min: 5, max: 65 });
    expect(fitRange([2, 5])).toEqual({ min: 0, max: 20 });
    expect(fitRange([97, 99])).toEqual({ min: 80, max: 100 });
    expect(fitRange([])).toEqual({ min: 0, max: 100 });
  });

  it("offers minutes for hourly rooms and hours for long ones", () => {
    expect(ranges(3600).map((r) => r.id)).toEqual(["15m", "30m", "window"]);
    expect(ranges(9 * 3600).map((r) => r.id)).toEqual(["1h", "4h", "window"]);
  });

  it("follows now inside the room, whole room for Window or after close", () => {
    const room = { openTs: 0, closeTs: 3600 };
    const [m15, , win] = ranges(3600) as [Range, Range, Range];
    expect(visibleSpan(m15, room, 0, 1200)).toEqual({ from: 390, to: 1290 });
    expect(visibleSpan(win, room, 0, 1200)).toEqual({ from: 0, to: 3600 });
    expect(visibleSpan(m15, room, 0, 4000)).toEqual({ from: 0, to: 3600 });
    expect(visibleSpan(m15, room, 0, 100)).toEqual({ from: 0, to: 190 });
  });
});
