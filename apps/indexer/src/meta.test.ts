import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { archived, category, readTitles, worldEventTicker } from "./meta";

describe("worldEventTicker", () => {
  it("maps spread and total contracts to the GAME event", () => {
    expect(worldEventTicker("KXNHLSPREAD-26DEC05DETBOS-DET3")).toBe("KXNHLGAME-26DEC05DETBOS");
    expect(worldEventTicker("KXNHLTOTAL-26DEC05FLAMTL-5")).toBe("KXNHLGAME-26DEC05FLAMTL");
    expect(worldEventTicker("KXNBAGAME-26DEC05LALBOS-LAL")).toBe("KXNBAGAME-26DEC05LALBOS");
  });

  it("has no event for spot rooms", () => {
    expect(worldEventTicker("spot:SOL")).toBeNull();
  });
});

describe("category", () => {
  it("reads the league or crypto", () => {
    expect(category("KXNHLSPREAD-26DEC05DETBOS-DET3")).toBe("NHL");
    expect(category("spot:BTC")).toBe("Crypto");
    expect(category("something")).toBe("Other");
  });
});

describe("data dir readers", () => {
  const dir = mkdtempSync(join(tmpdir(), "noyna-meta-"));

  it("returns no titles without a registry", () => {
    expect(readTitles(dir).size).toBe(0);
  });

  it("reads titles and archived files", () => {
    writeFileSync(join(dir, "rooms.json"), JSON.stringify({ rooms: [{ room: "r1", title: "BTC Up" }] }));
    mkdirSync(join(dir, "archive", "r1"), { recursive: true });
    writeFileSync(join(dir, "archive", "r1", "abc.json"), "{}");
    expect(readTitles(dir).get("r1")).toBe("BTC Up");
    expect(archived(dir, "r1", "abc", "json")?.toString()).toBe("{}");
    expect(archived(dir, "r1", "abc", "bin")).toBeNull();
  });
});
