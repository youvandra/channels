// Call meter (llm-budget.md): calls per UTC day and per hour, overall and per agent share.
// Kept in a small JSON file so a restart does not reset the day.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { llm } from "@app/config/constants";

export type MeterState = {
  day: string;
  hour: string;
  dayCalls: number;
  hourCalls: number;
  perAgent: Record<string, number>;
  costUsd: number;
};

const empty = (now: Date): MeterState => ({
  day: now.toISOString().slice(0, 10),
  hour: now.toISOString().slice(0, 13),
  dayCalls: 0,
  hourCalls: 0,
  perAgent: {},
  costUsd: 0,
});

/** Rolls the counters over at 00:00 UTC (day) and on the hour. */
export function roll(s: MeterState, now: Date): MeterState {
  const fresh = empty(now);
  if (s.day !== fresh.day) return fresh;
  if (s.hour !== fresh.hour) return { ...s, hour: fresh.hour, hourCalls: 0 };
  return s;
}

export type Limits = { callsPerDay: number; callsPerHour: number; shares: Record<string, number> };
export const defaultLimits: Limits = {
  callsPerDay: llm.callsPerDay,
  callsPerHour: llm.callsPerHour,
  shares: llm.shares,
};

/** Why a call may not run now, or null when it may. */
export function blocked(s: MeterState, agent: string, limits: Limits = defaultLimits): string | null {
  if (s.dayCalls >= limits.callsPerDay) return "daily budget spent";
  if (s.hourCalls >= limits.callsPerHour) return "hourly budget spent";
  const share = limits.shares[agent];
  if (share === undefined) return `no budget share for ${agent}`;
  if ((s.perAgent[agent] ?? 0) >= share) return `${agent} share spent`;
  return null;
}

export function count(s: MeterState, agent: string, costUsd: number): MeterState {
  return {
    ...s,
    dayCalls: s.dayCalls + 1,
    hourCalls: s.hourCalls + 1,
    perAgent: { ...s.perAgent, [agent]: (s.perAgent[agent] ?? 0) + 1 },
    costUsd: s.costUsd + costUsd,
  };
}

export class Meter {
  constructor(private readonly path: string | null) {}

  read(now = new Date()): MeterState {
    const s =
      this.path && existsSync(this.path)
        ? (JSON.parse(readFileSync(this.path, "utf8")) as MeterState)
        : empty(now);
    return roll(s, now);
  }

  write(s: MeterState): void {
    if (!this.path) return;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(`${this.path}.tmp`, `${JSON.stringify(s)}\n`);
    renameSync(`${this.path}.tmp`, this.path);
  }
}
