import { describe, expect, it } from "vitest";
import vectors from "../../../docs/spec/vectors.json";
import { clampCall, stakePreview, stakePts } from "./score";

type Vector = {
  name: string;
  input: { open_ts: number; ticks: unknown[]; posts: number[][]; first_m: number; outcome_bps: number };
  expected: { t: number; s: number };
};

describe("stakePts", () => {
  // Every vector with one call at the open and a flat market is exactly the preview's case.
  const flat = (vectors.vectors as Vector[]).filter(
    (v) =>
      v.input.ticks.length === 0 && v.input.posts.length === 1 && v.input.posts[0]?.[0] === v.input.open_ts,
  );

  it("has flat vectors to check against", () => {
    expect(flat.length).toBeGreaterThan(0);
  });

  for (const v of flat) {
    it(v.name, () => {
      const q = v.input.posts[0]?.[1] ?? 0;
      const pts = stakePts(q, v.input.first_m, v.input.outcome_bps, v.expected.t, v.expected.t);
      // The program stores S × 10⁸ truncated; one point is S × 100.
      expect(pts).toBeCloseTo(v.expected.s / 1e6, 4);
    });
  }

  it("scores 0 for a copy of the price", () => {
    expect(stakePts(5400, 5400, 10_000, 600, 3600)).toBeCloseTo(0, 10);
  });

  it("scales with the time left to the lock", () => {
    const full = stakePts(7000, 5000, 10_000, 2700, 2700);
    expect(stakePts(7000, 5000, 10_000, 900, 2700)).toBeCloseTo(full / 3, 10);
    expect(stakePts(7000, 5000, 10_000, 0, 2700)).toBe(0);
  });

  it("clamps like the program", () => {
    expect(clampCall(0)).toBe(200);
    expect(clampCall(10_000)).toBe(9800);
    expect(stakePts(10_000, 5000, 10_000, 1, 1)).toBeCloseTo(stakePts(9800, 5000, 10_000, 1, 1), 10);
  });

  it("previews both outcomes", () => {
    const p = stakePreview(7000, 5000, 2700, 2700);
    expect(p.yes).toBeCloseTo(16, 6);
    expect(p.no).toBeCloseTo(-24, 6);
  });
});
