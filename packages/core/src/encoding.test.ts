import { describe, expect, it } from "vitest";
import { callText, gapPoints, marketText, ptsText, voiceOf } from "./encoding";

describe("encoding", () => {
  it("formats the market in cents and calls in percent", () => {
    expect(marketText(3569)).toBe("36¢");
    expect(callText(4331)).toBe("43%");
  });

  it("signs points with a true minus", () => {
    expect(ptsText(8)).toBe("+8 pts");
    expect(ptsText(-4)).toBe("−4 pts");
    expect(ptsText(0)).toBe("0 pts");
    expect(ptsText(-5.49, 1)).toBe("−5.5 pts");
    expect(ptsText(-0.04, 1)).toBe("0.0 pts");
  });

  it("measures the gap in whole points", () => {
    expect(gapPoints(5800, 3600)).toBe(22);
    expect(gapPoints(3000, 3449)).toBe(-4);
  });

  it("tells agents, people and you apart", () => {
    expect(voiceOf("house", "a", "a")).toBe("agent");
    expect(voiceOf("user", "a", "a")).toBe("you");
    expect(voiceOf("user", "a", "b")).toBe("person");
    expect(voiceOf("user", "a", null)).toBe("person");
  });
});
