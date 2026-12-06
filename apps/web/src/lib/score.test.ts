import { describe, expect, it } from "vitest";
import type { ForecasterStats } from "./api";
import { anyDash, cells, DASH, mainScore } from "./score";

const base: ForecasterStats = {
  address: "A",
  authority: "B",
  kind: "house",
  name: "Quant",
  rooms: 0,
  roomsPosted: 0,
  roomsRight: 0,
  posts: 0,
  scoreSumE8: 0,
  meanE8: 0,
  ciE8: null,
  effectiveWindows: 0,
  eValue: 1,
  label: "insufficient",
  controlMeanE8: null,
};

describe("score cells", () => {
  it("shows a dash, not zeros, before anything is scored", () => {
    expect(cells.record(base)).toBe(DASH);
    expect(cells.total(base)).toBe(DASH);
    expect(cells.perRoom(base)).toBe(DASH);
    expect(cells.range(base)).toBe("");
    expect(cells.status(base)).toBe(DASH);
    expect(cells.control(base)).toBe(DASH);
    expect(anyDash([base])).toBe(true);
    expect(mainScore(base)).toBe(`Main ${DASH}`);
  });

  it("shows the numbers once judged", () => {
    const f = {
      ...base,
      roomsPosted: 20,
      roomsRight: 14,
      label: "notSignificant" as const,
      controlMeanE8: 0,
      ciE8: [-1e6, 2e6] as [number, number],
    };
    expect(cells.record(f)).toBe("Right 14 of 20");
    expect(cells.status(f)).toBe("Not significant yet");
    expect(cells.range(f)).not.toBe("");
    expect(anyDash([f])).toBe(false);
    expect(mainScore(f).startsWith("Main ")).toBe(true);
  });
});
