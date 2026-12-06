import { describe, expect, it } from "vitest";
import { untilText } from "./time";

describe("untilText", () => {
  it("counts seconds in the last 10 minutes", () => {
    expect(untilText(100 + 581, 100)).toBe("9:41");
    expect(untilText(107, 100)).toBe("0:07");
    expect(untilText(90, 100)).toBe("0:00");
  });

  it("uses minutes and hours before that", () => {
    expect(untilText(100 + 720, 100)).toBe("12m");
    expect(untilText(100 + 6 * 3600 + 720, 100)).toBe("6h 12m");
    expect(untilText(100 + 50 * 3600, 100)).toBe("2d 2h");
  });
});
