// One loop shape for every service: a round every `everyS` seconds, `--once` for a single round,
// `--minutes N` to stop after N minutes, and a pause file `DATA_DIR/<name>.paused`.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { env } from "./env";

export const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);

export function pauseFile(name: string, dir = env.DATA_DIR): string {
  return join(dir, `${name}.paused`);
}

/** Runs `step` and logs its error; one item failing never stops the others. */
export async function guarded(label: string, step: () => Promise<void>): Promise<void> {
  await step().catch((e: unknown) => log(`error ${label}: ${String(e)}`));
}

/** Retries a read that failed on a dropped connection (public RPCs close idle sockets). */
export async function retried<T>(read: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await read();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 1_000 * i));
    }
  }
}

export async function runLoop(name: string, everyS: number, round: () => Promise<void>): Promise<void> {
  const { values } = parseArgs({
    options: { once: { type: "boolean", default: false }, minutes: { type: "string" } },
  });
  const stopAt = values.minutes ? Date.now() + Number(values.minutes) * 60_000 : Number.POSITIVE_INFINITY;
  for (;;) {
    const started = Date.now();
    if (existsSync(pauseFile(name))) log(`${name} paused`);
    else await guarded(`${name} round`, round);
    if (values.once || Date.now() >= stopAt) break;
    const wait = everyS * 1000 - (Date.now() - started);
    await new Promise((r) => setTimeout(r, Math.max(1_000, wait)));
  }
}
