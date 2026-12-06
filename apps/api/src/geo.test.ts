import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { countryFrom, openGeo } from "./geo";

const table: Record<string, string> = { "8.8.8.8": "US", "36.73.0.1": "ID", "2001:db8::1": "SG" };
const reader = { get: (ip: string) => (table[ip] ? { country: { iso_code: table[ip] } } : null) };

describe("countryFrom", () => {
  it("reads the country of IPv4 and IPv6 addresses", () => {
    expect(countryFrom(reader, "8.8.8.8")).toBe("US");
    expect(countryFrom(reader, "36.73.0.1")).toBe("ID");
    expect(countryFrom(reader, "2001:db8::1")).toBe("SG");
  });

  it("gives undefined for unlisted, malformed and fallback addresses", () => {
    expect(countryFrom(reader, "127.0.0.1")).toBeUndefined();
    expect(countryFrom(reader, "direct")).toBeUndefined();
    expect(countryFrom(reader, "")).toBeUndefined();
  });

  it("gives undefined when the reader throws", () => {
    const broken = {
      get: () => {
        throw new Error("bad tree");
      },
    };
    expect(countryFrom(broken, "8.8.8.8")).toBeUndefined();
  });
});

describe("openGeo", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("hides every country when the database is missing or broken", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const dir = mkdtempSync(join(tmpdir(), "geo-"));
    dirs.push(dir);
    expect(openGeo(join(dir, "none.mmdb"))("8.8.8.8")).toBeUndefined();
    const bad = join(dir, "bad.mmdb");
    writeFileSync(bad, "not a database");
    expect(openGeo(bad)("8.8.8.8")).toBeUndefined();
  });
});
