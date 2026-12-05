import { describe, expect, it } from "vitest";
import { label, meanCi, roomEValue, windows } from "./significance";

const base = { openTs: 0, lockTs: 2700, firstM: 5000, ticks: [] };

describe("roomEValue", () => {
  it("is 1 when the forecaster never posts or copies the market", () => {
    expect(roomEValue({ ...base, outcomeBps: 10_000, posts: [] })).toBeCloseTo(1, 12);
    const ticks = [
      { ts: 600, bps: 6000 },
      { ts: 1200, bps: 4000 },
    ];
    const copy = ticks.map((t) => ({ ...t }));
    expect(roomEValue({ ...base, ticks, outcomeBps: 0, posts: [{ ts: 0, bps: 5000 }, ...copy] })).toBeCloseTo(
      1,
      12,
    );
  });

  it("matches the closed form for a flat market and one call from open", () => {
    // q = 0.7, m = 0.5, q' = 0.6; YES: ln(0.6/0.5); NO: ln(0.4/0.5)
    const yes = roomEValue({ ...base, outcomeBps: 10_000, posts: [{ ts: 0, bps: 7000 }] });
    const no = roomEValue({ ...base, outcomeBps: 0, posts: [{ ts: 0, bps: 7000 }] });
    expect(yes).toBeCloseTo(1.2, 12);
    expect(no).toBeCloseTo(0.8, 12);
  });

  it("weights a late call by the time it was held", () => {
    const e = roomEValue({ ...base, outcomeBps: 10_000, posts: [{ ts: 1350, bps: 7000 }] });
    expect(e).toBeCloseTo(Math.exp(0.5 * Math.log(1.2)), 12);
  });

  it("ignores ticks and posts after the lock", () => {
    const e = roomEValue({
      ...base,
      outcomeBps: 10_000,
      ticks: [{ ts: 2800, bps: 100 }],
      posts: [{ ts: 2800, bps: 9800 }],
    });
    expect(e).toBeCloseTo(1, 12);
  });
});

describe("windows", () => {
  it("averages overlapping rooms and multiplies windows", () => {
    const r = windows([
      { openTs: 0, lockTs: 100, eRoom: 2 },
      { openTs: 50, lockTs: 150, eRoom: 4 },
      { openTs: 200, lockTs: 300, eRoom: 0.5 },
    ]);
    expect(r).toEqual({ count: 2, w: 1.5 });
  });

  it("counts nothing for no rooms", () => {
    expect(windows([])).toEqual({ count: 0, w: 1 });
  });
});

describe("label", () => {
  it("needs 20 windows, then W >= 20 / k", () => {
    expect(label(19, 1e9, 4, 20, 20)).toBe("insufficient");
    expect(label(20, 4.99, 4, 20, 20)).toBe("notSignificant");
    expect(label(20, 5, 4, 20, 20)).toBe("holdsUp");
  });
});

describe("meanCi", () => {
  it("gives no interval below two rooms", () => {
    expect(meanCi([])).toEqual({ mean: 0, ci: null });
    expect(meanCi([3])).toEqual({ mean: 3, ci: null });
  });

  it("gives a symmetric 95% interval", () => {
    const { mean, ci } = meanCi([1, 3]);
    expect(mean).toBe(2);
    expect(ci?.[0]).toBeCloseTo(2 - 1.96, 12);
    expect(ci?.[1]).toBeCloseTo(2 + 1.96, 12);
  });
});
