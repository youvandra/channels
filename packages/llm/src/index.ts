// One way for the house agents to reach an LLM (D7): `complete(agent, prompt, schema)` returns a
// zod-checked object, or `unavailable` with a reason, and the agent falls back to its rules.
// Budget, one call at a time, timeout and the three-strikes rule all live here (llm-budget.md).
import { llm } from "@app/config/constants";
import type { z } from "zod";
import { blocked, count, defaultLimits, type Limits, Meter } from "./meter";
import { firstObject, type Provider, providerFromEnv } from "./providers";

export { blocked, count, type MeterState, roll } from "./meter";
export { cliProvider, firstObject, type Provider, ProviderError, providerFromEnv, unwrap } from "./providers";

export type Completion<T> =
  | { ok: true; value: T; costUsd: number; ms: number }
  /** `attempted`: the provider was asked (and the call counted), as opposed to refused up front. */
  | { ok: false; reason: string; attempted?: true };

export type LlmOptions = {
  provider: Provider | null;
  meterPath: string | null;
  timeoutMs?: number;
  limits?: Limits;
  /** Consecutive failures after which calls are refused for `coolDownMs`, then one probe runs. */
  maxStrikes?: number;
  coolDownMs?: number;
  now?: () => Date;
};

export class Llm {
  private queue: Promise<unknown> = Promise.resolve();
  private strikes = 0;
  private coolUntil = 0;
  private readonly meter: Meter;

  constructor(private readonly o: LlmOptions) {
    this.meter = new Meter(o.meterPath);
  }

  /** Spend so far today (calls and USD), for logs and the dry run. */
  usage() {
    return this.meter.read(this.o.now?.() ?? new Date());
  }

  complete<T>(agent: string, prompt: string, schema: z.ZodType<T>): Promise<Completion<T>> {
    // Concurrency 1: calls run one after another in arrival order.
    const run = this.queue.then(() => this.once(agent, prompt, schema));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async once<T>(agent: string, prompt: string, schema: z.ZodType<T>): Promise<Completion<T>> {
    const provider = this.o.provider;
    if (!provider) return { ok: false, reason: "no LLM provider (rules only)" };
    const now = this.o.now?.() ?? new Date();
    if (now.getTime() < this.coolUntil) return { ok: false, reason: "provider failing, cooling down" };
    const state = this.meter.read(now);
    const why = blocked(state, agent, this.o.limits ?? defaultLimits);
    if (why) return { ok: false, reason: why };
    // Every attempt counts against the budget, a timed-out one included.
    const counted = count(state, agent, 0);
    this.meter.write(counted);
    const started = Date.now();
    try {
      const raw = await provider(prompt, this.o.timeoutMs ?? llm.timeoutMs);
      this.meter.write({ ...this.meter.read(now), costUsd: counted.costUsd + raw.costUsd });
      const parsed = schema.safeParse(firstObject(raw.text));
      if (!parsed.success) throw new Error(`answer failed its schema: ${parsed.error.message.slice(0, 200)}`);
      this.strikes = 0;
      return { ok: true, value: parsed.data, costUsd: raw.costUsd, ms: Date.now() - started };
    } catch (e) {
      this.strikes++;
      if (this.strikes >= (this.o.maxStrikes ?? 3)) {
        this.coolUntil = now.getTime() + (this.o.coolDownMs ?? 10 * 60_000);
        this.strikes = 0;
      }
      return { ok: false, reason: String(e instanceof Error ? e.message : e), attempted: true };
    }
  }
}

export function llmFromEnv(meterPath: string | null): Llm {
  return new Llm({ provider: providerFromEnv(), meterPath });
}
