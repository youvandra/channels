import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { blocked, cliProvider, count, firstObject, Llm, type MeterState, roll, unwrap } from "./index";

const schema = z.object({ p_bps: z.number().int().min(0).max(10_000), claim: z.string() });
const meterPath = () => join(mkdtempSync(join(tmpdir(), "llm-")), "meter.json");
const limits = { callsPerDay: 3, callsPerHour: 2, shares: { Quant: 2, NewsHound: 5 } };

describe("answers", () => {
  it("unwraps an envelope and keeps its cost", () => {
    expect(unwrap('{"result":"{\\"p_bps\\":6100}","total_cost_usd":0.004}')).toEqual({
      text: '{"p_bps":6100}',
      costUsd: 0.004,
    });
    expect(unwrap('{"p_bps":6100}')).toEqual({ text: '{"p_bps":6100}', costUsd: 0 });
  });

  it("finds the first object inside a code fence", () => {
    expect(firstObject('Sure:\n```json\n{"p_bps": 5500, "claim": "a } b"}\n```')).toEqual({
      p_bps: 5500,
      claim: "a } b",
    });
    expect(() => firstObject("no json")).toThrow(/no JSON/);
  });
});

describe("meter", () => {
  const at = (iso: string) => new Date(iso);
  const s0: MeterState = roll(
    { day: "", hour: "", dayCalls: 0, hourCalls: 0, perAgent: {}, costUsd: 0 },
    at("2026-12-05T10:00:00Z"),
  );

  it("blocks on hour, day and agent share, and rolls over", () => {
    let s = count(s0, "Quant", 0);
    expect(blocked(s, "Quant", limits)).toBeNull();
    s = count(s, "Quant", 0);
    expect(blocked(s, "NewsHound", limits)).toBe("hourly budget spent");
    s = roll(s, at("2026-12-05T11:00:00Z"));
    expect(blocked(s, "Quant", limits)).toBe("Quant share spent");
    expect(blocked(s, "Other", limits)).toBe("no budget share for Other");
    s = count(s, "NewsHound", 0);
    expect(blocked(s, "NewsHound", limits)).toBe("daily budget spent");
    expect(blocked(roll(s, at("2026-12-06T00:00:00Z")), "Quant", limits)).toBeNull();
  });
});

describe("Llm", () => {
  it("checks the schema, meters cost and refuses over budget", async () => {
    const llm = new Llm({
      provider: async () => ({ text: '{"p_bps":6200,"claim":"x"}', costUsd: 0.01 }),
      meterPath: meterPath(),
      limits,
    });
    const a = await llm.complete("Quant", "p", schema);
    expect(a).toMatchObject({ ok: true, value: { p_bps: 6200, claim: "x" }, costUsd: 0.01 });
    await llm.complete("Quant", "p", schema);
    expect(await llm.complete("Quant", "p", schema)).toEqual({ ok: false, reason: "hourly budget spent" });
    expect(llm.usage()).toMatchObject({ dayCalls: 2, perAgent: { Quant: 2 } });
    expect(llm.usage().costUsd).toBeCloseTo(0.02);
  });

  it("cools down after three failures in a row", async () => {
    let calls = 0;
    let now = new Date("2026-12-05T10:00:00Z");
    const llm = new Llm({
      provider: async () => {
        calls++;
        return { text: '{"p_bps":"high"}', costUsd: 0 };
      },
      meterPath: meterPath(),
      limits: { callsPerDay: 100, callsPerHour: 100, shares: { Quant: 100 } },
      now: () => now,
    });
    for (let i = 0; i < 3; i++) {
      expect(await llm.complete("Quant", "p", schema)).toMatchObject({ ok: false, attempted: true });
    }
    expect(await llm.complete("Quant", "p", schema)).toEqual({
      ok: false,
      reason: "provider failing, cooling down",
    });
    expect(calls).toBe(3);
    now = new Date("2026-12-05T10:11:00Z");
    await llm.complete("Quant", "p", schema);
    expect(calls).toBe(4);
  });

  it("is rules-only without a provider", async () => {
    const llm = new Llm({ provider: null, meterPath: null });
    expect(await llm.complete("Quant", "p", schema)).toEqual({
      ok: false,
      reason: "no LLM provider (rules only)",
    });
  });

  it("runs a command with the prompt on stdin and times out", async () => {
    const echo = cliProvider("cat");
    expect(await echo('{"p_bps":1}', 5_000)).toEqual({ text: '{"p_bps":1}', costUsd: 0 });
    await expect(cliProvider("sleep 5")("x", 100)).rejects.toThrow(/timed out/);
    await expect(cliProvider("exit 3")("x", 5_000)).rejects.toThrow(/exit 3/);
  });

  it("kills every process the command started when it times out", async () => {
    const pidFile = join(mkdtempSync(join(tmpdir(), "llm-")), "pid");
    // The inner shell records its pid, then becomes `sleep`, behind a pipe that `sh` cannot exec.
    const cmd = `sh -c 'echo $$ > ${pidFile}; exec sleep 30' | cat`;
    await expect(cliProvider(cmd)("x", 300)).rejects.toThrow(/timed out/);
    const pid = Number(readFileSync(pidFile, "utf8"));
    await new Promise((r) => setTimeout(r, 100));
    expect(() => process.kill(pid, 0)).toThrow();
  });

  it("reports the exit code when the command never reads its stdin", async () => {
    const big = "x".repeat(1 << 20);
    expect(await cliProvider("echo '{}'")(big, 5_000)).toEqual({ text: "{}", costUsd: 0 });
    await expect(cliProvider("exit 3")(big, 5_000)).rejects.toThrow(/exit 3/);
  });
});
