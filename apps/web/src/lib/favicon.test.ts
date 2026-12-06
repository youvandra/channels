import { describe, expect, it } from "vitest";
import { withDot } from "./favicon";

describe("withDot", () => {
  it("adds one dot before the closing tag", () => {
    const out = withDot('<svg viewBox="0 0 32 32"><rect/></svg>\n', "rgb(217 72 31)");
    expect(out).toBe(
      '<svg viewBox="0 0 32 32"><rect/><circle cx="25" cy="7" r="7" fill="rgb(217 72 31)" stroke="white" stroke-width="2"/></svg>',
    );
  });
});
