// Providers behind `complete` (D7). `cli` runs any command that reads the prompt on stdin and
// prints JSON; the others are switched on by env once configured.
import { spawn } from "node:child_process";

export type Raw = { text: string; costUsd: number };
export type Provider = (prompt: string, timeoutMs: number) => Promise<Raw>;

export class ProviderError extends Error {}

/** Runs `command` through the shell, prompt on stdin, and returns stdout. */
export function cliProvider(command: string): Provider {
  return (prompt, timeoutMs) =>
    new Promise((resolve, reject) => {
      // Its own process group, so a timeout kills everything the shell started (a pipeline, or
      // `cd x && cmd`), not only `sh`; a survivor would keep spending after the call failed.
      const child = spawn("sh", ["-c", command], { stdio: ["pipe", "pipe", "pipe"], detached: true });
      let out = "";
      let err = "";
      const timer = setTimeout(() => {
        try {
          if (child.pid) process.kill(-child.pid, "SIGKILL");
        } catch {
          child.kill("SIGKILL"); // the group is already gone, or this platform has none
        }
        reject(new ProviderError(`timed out after ${timeoutMs} ms`));
      }, timeoutMs);
      child.stdout.on("data", (d: Buffer) => {
        out += d.toString();
      });
      child.stderr.on("data", (d: Buffer) => {
        err += d.toString();
      });
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(new ProviderError(e.message));
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) reject(new ProviderError(`exit ${code}: ${err.slice(0, 200)}`));
        else resolve(unwrap(out));
      });
      // A command that exits without reading stdin closes the pipe; its exit code is reported on
      // "close", so the write's EPIPE must not escape as an unhandled error.
      child.stdin.on("error", () => {});
      child.stdin.end(prompt);
    });
}

/**
 * Some commands print the answer inside an envelope: `{ "result": "<text>", "total_cost_usd": n }`.
 * Plain JSON passes through with cost 0.
 */
export function unwrap(stdout: string): Raw {
  const trimmed = stdout.trim();
  try {
    const env = JSON.parse(trimmed) as unknown;
    if (env && typeof env === "object" && "result" in env && typeof env.result === "string") {
      const cost = "total_cost_usd" in env && typeof env.total_cost_usd === "number" ? env.total_cost_usd : 0;
      return { text: env.result, costUsd: cost };
    }
  } catch {
    // Not an envelope: the text itself should hold the JSON object.
  }
  return { text: trimmed, costUsd: 0 };
}

/** First balanced `{...}` object in `text` (answers sometimes come in a code fence). */
export function firstObject(text: string): unknown {
  const start = text.indexOf("{");
  if (start === -1) throw new ProviderError("no JSON object in the answer");
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new ProviderError("unterminated JSON object in the answer");
}

export function providerFromEnv(env: Record<string, string | undefined> = process.env): Provider | null {
  const name = env.LLM_PROVIDER ?? "none";
  if (name === "cli") {
    if (!env.LLM_COMMAND) throw new Error("LLM_PROVIDER=cli needs LLM_COMMAND");
    return cliProvider(env.LLM_COMMAND);
  }
  if (name === "none") return null;
  if (name === "anthropic-api" || name === "bedrock") {
    // Stubs (D7): wired once a key exists; until then every call falls back to rules.
    return async () => {
      throw new ProviderError(`${name} provider is not configured yet`);
    };
  }
  throw new Error(`unknown LLM_PROVIDER ${name}`);
}
