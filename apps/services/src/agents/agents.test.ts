import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  clampCall,
  crossTrigger,
  fitClaim,
  flowRule,
  flowTrigger,
  lineParts,
  matchPolymarket,
  newsQuery,
  quantFair,
  queueOrder,
  realizedVol,
  unseen,
} from "./rules";
import { AGENTS, fencedBlocks, loadSpec, parseSpec, render, SPEC_PATH } from "./spec";

const spec = loadSpec();
const c = spec.config;

describe("agents.md", () => {
  it("holds a prompt for every agent, the output format and the numbers", () => {
    for (const a of AGENTS) expect(spec.prompts[a]).toContain(`You are ${a}`);
    expect(spec.output).toContain('"p_bps"');
    expect(c.maxStepBps).toBe(1500);
    expect(spec.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashes the exact file", () => {
    const text = readFileSync(SPEC_PATH, "utf8");
    expect(parseSpec(text).sha256).toBe(spec.sha256);
    expect(parseSpec(`${text} `).sha256).not.toBe(spec.sha256);
  });

  it("refuses a prompt slot without a value", () => {
    expect(render("{{a}} and {{b}}", { a: 1, b: "x" })).toBe("1 and x");
    expect(() => render("{{a}} {{missing}}", { a: 1 })).toThrow(/missing/);
  });

  it("reads fenced blocks by their tag", () => {
    const blocks = fencedBlocks("x\n```text prompt A\nhello\n```\n```json cfg\n{}\n```\n");
    expect([...blocks.entries()]).toEqual([
      ["prompt A", "hello"],
      ["cfg", "{}"],
    ]);
  });
});

describe("rules", () => {
  it("measures realized volatility from one-minute closes", () => {
    expect(realizedVol([100, 100, 100])).toBe(0);
    const up = Array.from({ length: 61 }, (_, i) => 100 * 1.001 ** i * (i % 2 ? 1.0005 : 1));
    expect(realizedVol(up)).toBeGreaterThan(0.1);
    expect(Number.isNaN(realizedVol([100]))).toBe(true);
  });

  it("floors Quant's volatility and prices the window", () => {
    const flat = quantFair(c, { spot: 101, open: 100, secondsLeft: 1800, closes: [100, 100, 100] });
    expect(flat.vol).toBe(c.quant.volFloor);
    expect(flat.fairBps).toBeGreaterThan(9_000);
  });

  it("fires ChainFlow on enough one-sided flow and leans the price", () => {
    expect(flowTrigger(c, 8, 1)).toBe(false);
    expect(flowTrigger(c, 6, 5)).toBe(false);
    expect(flowTrigger(c, 9, 3)).toBe(true);
    expect(flowRule(c, 5_000, 9, 3)).toBe(5_250);
  });

  it("fires CrossMarket on a gap that moved since it last acted", () => {
    expect(crossTrigger(c, 5_400, 5_000, null)).toBe(true);
    expect(crossTrigger(c, 5_200, 5_000, null)).toBe(false);
    expect(crossTrigger(c, 5_450, 5_000, 5_400)).toBe(false);
    expect(crossTrigger(c, 5_500, 5_000, 5_400)).toBe(true);
  });

  it("matches the same line on Polymarket only when one market fits", () => {
    const title = "DET Red Wings -2.5 · DET vs BOS (Dec 5)";
    expect(lineParts(title)).toEqual({ nickname: "Red Wings", line: "-2.5" });
    expect(lineParts("DET@BOS Over 6.5 · DET vs BOS (Dec 5)")).toBeNull();
    const close = 1_796_504_400;
    const game = close * 1000 - 3 * 3_600_000;
    const m = (question: string, yesBps: number | null = 3_000, startMs = game) => ({
      question,
      yesBps,
      startMs,
    });
    const t15 = "DET Red Wings -1.5 · DET vs BOS (Dec 5)";
    expect(matchPolymarket(t15, close, [m("Spread: Red Wings (-1.5)"), m("Red Wings vs. Bruins")])).toEqual(
      m("Spread: Red Wings (-1.5)"),
    );
    expect(matchPolymarket(title, close, [m("Spread: Red Wings (-1.5)")])).toBeNull();
    expect(
      matchPolymarket(t15, close, [m("Spread: Red Wings (-1.5)", 3_000, game - 2 * 86_400_000)]),
    ).toBeNull();
    expect(matchPolymarket(t15, close, [m("Spread: Red Wings (-1.5)", null)])).toBeNull();
    expect(
      matchPolymarket(t15, close, [m("Spread: Red Wings (-1.5)"), m("Spread: Red Wings (-1.5)")]),
    ).toBeNull();
  });

  it("searches news by nickname or asset and keeps only fresh unseen headlines", () => {
    expect(newsQuery("DET Red Wings -2.5 · DET vs BOS", null)).toBe('"Red Wings"');
    expect(newsQuery("BTC Up 14:00–15:00 UTC", "BTC")).toBe("bitcoin");
    expect(newsQuery("DET@BOS Over 6.5 · x", null)).toBeNull();
    const now = 10_000_000;
    const items = [
      { url: "a", seenAt: now - 60_000 },
      { url: "b", seenAt: now - 7_200_000 },
      { url: "c", seenAt: now - 1_000 },
    ];
    expect(unseen(c, items, new Set(["c"]), now).map((i) => i.url)).toEqual(["a"]);
  });

  it("clamps a call to 15 points from the current one and to 2–98%", () => {
    expect(clampCall(9_000, 5_000, 1_500)).toBe(6_500);
    expect(clampCall(1_000, 5_000, 1_500)).toBe(3_500);
    expect(clampCall(5_400, 5_000, 1_500)).toBe(5_400);
    expect(clampCall(10_000, 9_500, 1_500)).toBe(9_800);
  });

  it("fits a claim in 140 bytes on a character boundary", () => {
    expect(fitClaim("  short   claim ")).toBe("short claim");
    const long = fitClaim("é".repeat(100));
    expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(140);
    expect(long.endsWith("…")).toBe(true);
  });

  it("orders the queue by lock, main first, then age, and drops stale triggers", () => {
    const t = (id: string, lockTs: number, kind: 0 | 1, createdS: number) => ({ id, lockTs, kind, createdS });
    const out = queueOrder(
      [t("a", 200, 0, 90), t("b", 100, 0, 90), t("c", 100, 1, 95), t("d", 50, 1, 0)],
      100,
      60,
    );
    expect(out.map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
});
