// docs/spec/agents.md is the agents' source of truth: prompts and numbers are read from its
// fenced blocks, and its sha256 is the pre-registered hash.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const AGENTS = ["ChainFlow", "CrossMarket", "Quant", "NewsHound"] as const;
export type AgentName = (typeof AGENTS)[number];

const configSchema = z.object({
  maxStepBps: z.number().int().positive(),
  pollEveryS: z.record(z.enum(AGENTS), z.number().int().positive()),
  quant: z.object({ minGapBps: z.number(), volWindowMin: z.number().int(), volFloor: z.number() }),
  crossMarket: z.object({ minGapBps: z.number(), minMoveBps: z.number() }),
  chainFlow: z.object({
    windowS: z.number().int(),
    minTx: z.number().int(),
    minTilt: z.number(),
    tiltStepBps: z.number(),
  }),
  newsHound: z.object({ maxHeadlines: z.number().int(), maxAgeS: z.number().int() }),
});
export type AgentsConfig = z.infer<typeof configSchema>;

export type AgentsSpec = {
  sha256: string;
  config: AgentsConfig;
  output: string;
  prompts: Record<AgentName, string>;
};

export const SPEC_PATH = join(import.meta.dirname, "../../../../docs/spec/agents.md");

/** Fenced blocks keyed by their info string after the language, e.g. "prompt Quant". */
export function fencedBlocks(markdown: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /^```(\w+) ([^\n]+)\n([\s\S]*?)^```$/gm;
  for (const m of markdown.matchAll(re)) out.set((m[2] ?? "").trim(), (m[3] ?? "").trimEnd());
  return out;
}

export function parseSpec(markdown: string): AgentsSpec {
  const blocks = fencedBlocks(markdown);
  const need = (key: string) => {
    const b = blocks.get(key);
    if (b === undefined) throw new Error(`agents.md has no block "${key}"`);
    return b;
  };
  const prompts = Object.fromEntries(AGENTS.map((a) => [a, need(`prompt ${a}`)])) as Record<
    AgentName,
    string
  >;
  return {
    sha256: createHash("sha256").update(markdown).digest("hex"),
    config: configSchema.parse(JSON.parse(need("agents-config"))),
    output: need("output"),
    prompts,
  };
}

export function loadSpec(path = SPEC_PATH): AgentsSpec {
  return parseSpec(readFileSync(path, "utf8"));
}

/** Fills `{{name}}` slots; a slot without a value is an error, so no prompt ships half-filled. */
export function render(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
    const v = values[k];
    if (v === undefined) throw new Error(`prompt slot {{${k}}} has no value`);
    return String(v);
  });
}
