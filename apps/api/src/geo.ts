// Country of a client address, from a local MaxMind-format database (DB-IP "IP to Country Lite",
// CC BY 4.0, refreshed on the box by noyna-geoip.timer). Only the trade-link geofence uses it.
import { readFileSync, statSync } from "node:fs";
import { isIP } from "node:net";
import { type CountryResponse, Reader } from "mmdb-lib";

export type CountryOf = (ip: string) => string | undefined;

const RECHECK_MS = 10 * 60 * 1000;

/** Two-letter country of `ip`, or undefined when the address is private, malformed or not listed. */
export function countryFrom(
  reader: { get(ip: string): { country?: { iso_code?: string } } | null },
  ip: string,
): string | undefined {
  if (!isIP(ip)) return undefined;
  try {
    return reader.get(ip)?.country?.iso_code;
  } catch {
    return undefined;
  }
}

/**
 * Opens the database at `path` and reopens it when the file changes (checked every 10 minutes).
 * A missing or broken file gives undefined for every address, so trade links stay hidden.
 */
export function openGeo(path: string, nowMs: () => number = Date.now): CountryOf {
  let reader: Reader<CountryResponse> | null = null;
  let mtimeMs = -1;
  let checkedAt = Number.NEGATIVE_INFINITY;
  let warned = false;

  function refresh() {
    checkedAt = nowMs();
    try {
      const m = statSync(path).mtimeMs;
      if (m === mtimeMs) return;
      reader = new Reader<CountryResponse>(readFileSync(path));
      mtimeMs = m;
      console.log(new Date().toISOString(), `geoip ${reader.metadata.databaseType} ${path}`);
    } catch (err) {
      if (reader === null && !warned) {
        warned = true;
        console.warn(
          new Date().toISOString(),
          `geoip unavailable (${(err as Error).message}); trade links hidden`,
        );
      }
    }
  }

  return (ip) => {
    if (nowMs() - checkedAt >= RECHECK_MS) refresh();
    return reader ? countryFrom(reader, ip) : undefined;
  };
}
