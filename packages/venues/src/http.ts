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
    headers: { accept: "application/json", "user-agent": "channels/0.1", ...headers },
    signal: AbortSignal.timeout(venues.httpTimeoutMs),
  });
  const body = await res.text();
  if (!res.ok) throw new HttpError(url, res.status);
  return { url, status: res.status, body, json: JSON.parse(body) as T, fetchedAt: Date.now() };
}
