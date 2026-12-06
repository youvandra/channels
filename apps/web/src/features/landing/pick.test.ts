import { describe, expect, it } from "vitest";
import { pickShown } from "./pick";

const room = (address: string, agentsBps: number | null, posts: number, lockTs = 0) => ({
  address,
  agentsBps,
  posts,
  lockTs,
});

describe("pickShown", () => {
  it("takes the first room taking calls that has an agent call", () => {
    const callable = [room("empty", null, 0), room("a", 6000, 2), room("b", 5000, 1)];
    expect(pickShown(callable, [room("old", 5000, 3)], [])?.address).toBe("a");
  });

  it("falls back to the newest stopped room with calls", () => {
    const stopped = [room("older", 7000, 3, 100), room("none", null, 0, 300), room("newer", null, 1, 200)];
    expect(pickShown([room("empty", null, 0)], stopped, [room("res", 5000, 4)])?.address).toBe("newer");
  });

  it("then the latest result, then an empty room taking calls", () => {
    expect(pickShown([room("empty", null, 0)], [], [room("res", 5000, 4)])?.address).toBe("res");
    expect(pickShown([room("empty", null, 0)], [], [])?.address).toBe("empty");
    expect(pickShown([], [], [])).toBeUndefined();
  });
});
