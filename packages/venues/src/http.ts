// One fetch path for every outside source: timeout, a plain user agent, the raw body kept
// so the keeper can archive exactly what it read.
import { venues } from "@app/config/constants";

export type Fetched<T> = { url: string; status: number; body: string; json: T; fetchedAt: number };

export class HttpError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
  ) {
    super(`${status} from ${url}`);
  }
}

export async function getJson<T = unknown>(
  url: string,
  headers: Record<string, string> = {},
): Promise<Fetched<T>> {
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "noyna/0.1", ...headers },
    signal: AbortSignal.timeout(venues.httpTimeoutMs),
  });
  const body = await res.text();
  if (!res.ok) throw new HttpError(url, res.status);
  return { url, status: res.status, body, json: JSON.parse(body) as T, fetchedAt: Date.now() };
}

/**
 * One JSON-RPC call, body kept byte for byte. Errors name only the host: RPC URLs often carry
 * an API key in the query string.
 */
export async function rpcCall<T = unknown>(
  url: string,
  method: string,
  params: unknown[],
): Promise<Fetched<T>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "noyna/0.1" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(venues.httpTimeoutMs),
  });
  const body = await res.text();
  const host = new URL(url).host;
  if (!res.ok) throw new HttpError(`${method} on ${host}`, res.status);
  const json = JSON.parse(body) as { result?: T; error?: { message?: string } };
  if (json.error) throw new Error(`${method} on ${host}: ${json.error.message ?? "rpc error"}`);
  return { url: host, status: res.status, body, json: json.result as T, fetchedAt: Date.now() };
}
