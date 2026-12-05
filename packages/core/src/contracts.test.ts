import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { percent, points, rightOf } from "./copy";
import { errorSentences } from "./errors";
import { callRequest, room } from "./schemas";

const spec = (name: string) => readFileSync(new URL(`../../../docs/spec/${name}`, import.meta.url), "utf8");

describe("program errors", () => {
  it("has a sentence for every error in the program spec", () => {
    const names = [...spec("program.md").matchAll(/^\| 60\d\d \| (\w+) \|/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(30);
    for (const name of names) expect(errorSentences).toHaveProperty(name as string);
  });
});

describe("copy", () => {
  it("turns program scores into signed points", () => {
    expect(points(16_000_000)).toBe("+16 pts");
    expect(points(-24_000_000)).toBe("−24 pts");
    expect(points(9_244, 2)).toBe("+0.01 pts");
    expect(points(0)).toBe("0 pts");
    expect(rightOf(14, 20)).toBe("Right 14 of 20");
    expect(percent(6_300)).toBe("63%");
  });
});

describe("schemas", () => {
  const addr = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

  it("accepts a room and rejects a probability above 100%", () => {
    const sample = {
      address: addr,
      kind: "main",
      status: "open",
      priceSource: "kalshi",
      market: {
        worldMarket: addr,
        title: "Lakers vs Celtics",
        category: "sports",
        imageUrl: null,
        eventTicker: "KXNBAGAME-25DEC07LALBOS",
        worldUrl: "https://world.xyz/event/KXNBAGAME-25DEC07LALBOS",
        closeTs: 1_765_100_000,
      },
      openTs: 1_765_000_000,
      lockTs: 1_765_090_000,
      closeTs: 1_765_100_000,
      marketPriceBps: 5_400,
      marketPriceTs: 1_765_000_060,
      outcomeBps: null,
      forecasters: 4,
      posts: 9,
      tradeLinks: true,
    };
    expect(room.parse(sample).marketPriceBps).toBe(5_400);
    expect(room.safeParse({ ...sample, marketPriceBps: 10_001 }).success).toBe(false);
  });

  it("caps the claim at 140 bytes, counting UTF-8", () => {
    const base = { authority: addr, room: addr, pBps: 6_300, nonce: 1, expiry: 1, signature: "1".repeat(88) };
    expect(callRequest.safeParse({ ...base, claim: "a".repeat(140) }).success).toBe(true);
    expect(callRequest.safeParse({ ...base, claim: "é".repeat(71) }).success).toBe(false);
  });
});

describe("score vectors", () => {
  it("ship with the spec and agree with the table", () => {
    const { vectors } = JSON.parse(spec("vectors.json")) as {
      vectors: { name: string; expected: { s: number } }[];
    };
    expect(vectors).toHaveLength(15);
    const table = spec("scoring.md");
    for (const v of vectors) expect(table).toContain(`| ${v.name} |`);
  });
});
