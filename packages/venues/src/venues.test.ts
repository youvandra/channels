import { afterEach, describe, expect, it, vi } from "vitest";
import { rpcCall } from "./http";
import { coingeckoItems, gdeltTime, newsSource, readNews } from "./inputs";
import { type KalshiEvent, kalshiMid } from "./kalshi";
import { kalshiLines, matchWorldLine, parseWorldLine } from "./match";
import { normCdf, readSpot, readWindowOpen, upFairBps } from "./spot";
import {
  base58,
  decodeWorldMarket,
  leagueFromImage,
  readWorldResolution,
  resolveEventIn,
  unbase58,
  WORLD_LAYOUT,
} from "./world";

function marketBytes(o: {
  startMs?: bigint;
  endMs?: bigint;
  resolved?: number;
  payout?: number;
  flag?: number;
}) {
  const b = Buffer.alloc(320);
  Buffer.from("dbbed53700e3c69a", "hex").copy(b, 0);
  b.fill(7, WORLD_LAYOUT.yesMint, WORLD_LAYOUT.yesMint + 32);
  b.fill(8, WORLD_LAYOUT.noMint, WORLD_LAYOUT.noMint + 32);
  b.writeUInt16LE(o.payout ?? 0, WORLD_LAYOUT.payoutBps);
  b.writeBigInt64LE(o.startMs ?? 0n, WORLD_LAYOUT.windowStartMs);
  b.writeBigInt64LE(o.endMs ?? 0n, WORLD_LAYOUT.windowEndMs);
  b[WORLD_LAYOUT.flag274] = o.flag ?? 0;
  b[WORLD_LAYOUT.resolved] = o.resolved ?? 0;
  return b;
}

describe("World market accounts", () => {
  it("decode an Up market with its window", () => {
    const m = decodeWorldMarket("x", marketBytes({ startMs: 1_765_000_000_000n, endMs: 1_765_003_600_000n }));
    expect(m?.window).toEqual({ startMs: 1_765_000_000_000, endMs: 1_765_003_600_000 });
    expect(m?.flag274).toBe(0);
    expect(m?.yesMint).toBe(base58(new Uint8Array(32).fill(7)));
  });

  it("decode a resolved game market without a window", () => {
    const m = decodeWorldMarket("x", marketBytes({ resolved: 1, payout: 10_000, flag: 1 }));
    expect(m).toMatchObject({ window: null, resolved: true, payoutBps: 10_000, flag274: 1 });
  });

  it("refuse other account types", () => {
    const b = marketBytes({});
    b[0] = 0;
    expect(decodeWorldMarket("x", b)).toBeNull();
    expect(decodeWorldMarket("x", b.subarray(0, 300))).toBeNull();
  });

  it("base58 keeps leading zeros", () => {
    expect(base58(new Uint8Array([0, 0, 1]))).toBe("112");
  });

  it("league comes from the image path", () => {
    expect(leagueFromImage("https://m.world.xyz/nhl/nisl.png")).toBe("NHL");
    expect(leagueFromImage("https://elsewhere.example/nhl/x.png")).toBeNull();
  });
});

describe("World line names", () => {
  it("parse spreads and totals", () => {
    expect(parseWorldLine("EDM Oilers -3.5 (Yes)", "EDM35-Y")).toEqual({
      type: "spread",
      team: "EDM",
      line: 3.5,
    });
    expect(parseWorldLine("NYJ@LAC Over 41.5 (Yes)", "O415-Y")).toEqual({
      type: "total",
      away: "NYJ",
      home: "LAC",
      line: 41.5,
    });
    expect(parseWorldLine("MON Canadiens -1.5 (Yes)", "MON15-Y")).toMatchObject({ team: "MTL" });
  });

  it("skip names it cannot read safely", () => {
    expect(parseWorldLine("Draw (Yes)", "DRAW-Y")).toBeNull();
    expect(parseWorldLine("BTC Up", "BTC-UP")).toBeNull();
    expect(parseWorldLine("EDM Oilers -3.5 (Yes)", "CGY35-Y")).toBeNull();
  });
});

const NOW = Date.parse("2026-12-05T12:00:00Z");
const market = (ticker: string, strike: number, bid: number, ask: number, end = "2026-12-05T21:00:00Z") => ({
  ticker,
  event_ticker: ticker.split("-").slice(0, 2).join("-"),
  status: "active",
  yes_sub_title: "",
  floor_strike: strike,
  close_time: "2026-12-07T18:00:00Z",
  expected_expiration_time: end,
  yes_bid_dollars: bid,
  yes_ask_dollars: ask,
});
const events: KalshiEvent[] = [
  {
    event_ticker: "KXNHLSPREAD-26DEC05DETBOS",
    series_ticker: "KXNHLSPREAD",
    title: "Detroit vs Boston: Spread",
    sub_title: "DET vs BOS (Dec 5)",
    markets: [
      market("KXNHLSPREAD-26DEC05DETBOS-BOS3", 2.5, 0.25, 0.26),
      market("KXNHLSPREAD-26DEC05DETBOS-DET2", 1.5, 0, 0.2),
    ],
  },
  {
    event_ticker: "KXNFLTOTAL-26DEC06CINCLE",
    series_ticker: "KXNFLTOTAL",
    title: "Cincinnati vs Cleveland: Total Points",
    sub_title: "CIN vs CLE (Dec 6)",
    markets: [market("KXNFLTOTAL-26DEC06CINCLE-42", 41.5, 0.5, 0.52, "2026-12-06T21:00:00Z")],
  },
];
const lines = kalshiLines(events);
const H48 = 48 * 3600_000;

describe("Kalshi", () => {
  it("mid needs a two-sided, tight book", () => {
    expect(kalshiMid({ yes_bid_dollars: 0.25, yes_ask_dollars: 0.26 })).toBe(2550);
    expect(kalshiMid({ yes_bid_dollars: 0, yes_ask_dollars: 0.2 })).toBeNull();
    expect(kalshiMid({ yes_bid_dollars: 0.3, yes_ask_dollars: 1 })).toBeNull();
    expect(kalshiMid({ yes_bid_dollars: 0.3, yes_ask_dollars: 0.45 })).toBeNull();
  });

  it("match a spread by team and line", () => {
    const m = matchWorldLine({ type: "spread", team: "BOS", line: 2.5 }, lines, NOW, H48);
    expect(m?.line.market.ticker).toBe("KXNHLSPREAD-26DEC05DETBOS-BOS3");
    expect(m?.midBps).toBe(2550);
    expect(m?.endMs).toBe(Date.parse("2026-12-05T21:00:00Z"));
  });

  it("match a total in either team order", () => {
    const m = matchWorldLine({ type: "total", away: "CLE", home: "CIN", line: 41.5 }, lines, NOW, H48);
    expect(m?.line.market.ticker).toBe("KXNFLTOTAL-26DEC06CINCLE-42");
  });

  it("skip one-sided books, other leagues, other lines and far games", () => {
    expect(matchWorldLine({ type: "spread", team: "DET", line: 1.5 }, lines, NOW, H48)).toBeNull();
    expect(matchWorldLine({ type: "spread", team: "BOS", line: 2.5 }, lines, NOW, H48, "NFL")).toBeNull();
    expect(matchWorldLine({ type: "spread", team: "BOS", line: 3.5 }, lines, NOW, H48)).toBeNull();
    expect(matchWorldLine({ type: "spread", team: "BOS", line: 2.5 }, lines, NOW, 3600_000)).toBeNull();
  });

  it("refuse an ambiguous match", () => {
    const [spread] = events;
    if (!spread) throw new Error("fixture");
    const twice = kalshiLines([spread, { ...spread, event_ticker: "KXNHLSPREAD-26DEC06BOSNYR" }]);
    expect(matchWorldLine({ type: "spread", team: "BOS", line: 2.5 }, twice, NOW, H48)).toBeNull();
  });
});

describe("Up fair value", () => {
  it("normal CDF", () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 7);
    expect(normCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normCdf(-1.96)).toBeCloseTo(0.025, 3);
  });

  it("is 50% at the open price and moves with spot", () => {
    expect(upFairBps(100, 100, 1800, 0.5)).toBe(5000);
    expect(upFairBps(100.2, 100, 1800, 0.5)).toBeGreaterThan(5000);
    expect(upFairBps(99.8, 100, 1800, 0.5)).toBeLessThan(5000);
    expect(upFairBps(101, 100, 0, 0.5)).toBe(10_000);
    expect(upFairBps(99, 100, 0, 0.5)).toBe(0);
  });

  it("a 0.1% move with 30 min left on 50% vol is about 60%", () => {
    // z = ln(1.001) / (0.5 * sqrt(1800 / 31536000)) = 0.0009995 / 0.0037776 ≈ 0.2646 → Φ ≈ 0.6043
    expect(upFairBps(100.1, 100, 1800, 0.5)).toBeGreaterThanOrEqual(6040);
    expect(upFairBps(100.1, 100, 1800, 0.5)).toBeLessThanOrEqual(6046);
  });
});

describe("news", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("reads GDELT timestamps", () => {
    expect(gdeltTime("20261205T113000Z")).toBe(Date.UTC(2026, 11, 5, 11, 30, 0));
    expect(gdeltTime("bad")).toBeNaN();
  });

  it("reads no news and makes no request when no news source is set", async () => {
    vi.stubEnv("NEWS_SOURCE", "");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(newsSource()).toBe("none");
    expect(await readNews("bitcoin", "BTC")).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reads CoinGecko headlines for a coin and keeps news rows only", () => {
    const rows = [
      {
        title: "Bitcoin falls below $41,000",
        url: "https://cryptobriefing.com/a",
        posted_at: "2026-12-05T13:31:20Z",
        type: "news",
        source_name: "Crypto Briefing",
        related_coin_ids: ["bitcoin"],
      },
      { title: "How to buy", url: "https://x.test/g", posted_at: "2026-12-05T13:00:00Z", type: "guide" },
      { title: "No date", url: "https://x.test/n", posted_at: "", type: "news" },
    ];
    expect(coingeckoItems(rows)).toEqual([
      {
        url: "https://cryptobriefing.com/a",
        title: "Bitcoin falls below $41,000",
        seenAt: Date.UTC(2026, 11, 5, 13, 31, 20),
        domain: "Crypto Briefing",
      },
    ]);
  });

  it("asks CoinGecko with the key header, and nothing for a room with no coin", async () => {
    vi.stubEnv("NEWS_SOURCE", "coingecko");
    vi.stubEnv("COINGECKO_API_KEY", "test-key");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]"));
    expect(await readNews('"Red Wings"', null)).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await readNews("solana", "SOL")).toEqual([]);
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/news?coin_id=solana");
    expect((init.headers as Record<string, string>)["x-cg-pro-api-key"]).toBe("test-key");
  });
});

describe("Pyth spot", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function stubHermes() {
    const calls: { url: string; auth: string | null }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, auth: new Headers(init.headers).get("authorization") });
      const body = { parsed: [{ price: { price: "8912345000000", expo: -8, publish_time: 1 } }] };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    return calls;
  }

  it("reads latest and window-open prices from Hermes with a bearer key", async () => {
    vi.stubEnv("PYTH_API_KEY", "test-key");
    const calls = stubHermes();
    expect((await readSpot("BTC")).price).toBeCloseTo(89_123.45, 6);
    expect((await readWindowOpen("BTC", 1_765_000_000)).price).toBeCloseTo(89_123.45, 6);
    expect(calls[0]?.url).toContain("/v2/updates/price/latest?ids%5B%5D=e62df6c8");
    expect(calls[1]?.url).toContain("/v2/updates/price/1765000000?ids%5B%5D=e62df6c8");
    expect(calls.every((c) => c.auth === "Bearer test-key")).toBe(true);
    expect(calls.every((c) => !c.url.includes("test-key"))).toBe(true);
  });
});

describe("World resolve event", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const MARKET = "4ihN2Rusd5PZQrnuZfGm3QBG2JNfkyscedhyHcqvTbaD";
  const OTHER = "5NtXo8ZrQQR5tiLBudPXXR5N4EJzAEpzL5eJDYvHXgFw";
  const SIGNER = "DDucv2DeUsTsg1rfAcWAnUSUVpqfdHEzxX66ARB2JYVg";
  // The inner instruction World ran at 15:00:02 UTC on 5 Dec 2026 when it resolved MARKET YES.
  const REAL_EVENT =
    "e445a52e51cb9a1d7e4928eeee5135f1374183105dff1870a68423c394c2f606c4c14133c050d5e7e6acbdb5716b036e1027";
  const event = (market: string, payout: number) =>
    base58(
      Buffer.concat([
        Buffer.from("e445a52e51cb9a1d7e4928eeee5135f1", "hex"),
        Buffer.from(unbase58(market)),
        Buffer.from([payout & 0xff, payout >> 8]),
      ]),
    );
  const tx = (
    data: string,
    program = "prediCtPZCttYMvm2W3PtxmMxLmT1dtN7riU6Cxh6tM",
    err: unknown = null,
  ) => ({
    slot: 477819600,
    transaction: { message: { accountKeys: [SIGNER, MARKET, program] } },
    meta: { err, innerInstructions: [{ index: 0, instructions: [{ programIdIndex: 2, data }] }] },
  });

  it("reads the YES payout from World's real resolve event", () => {
    expect(unbase58(base58(Buffer.from(REAL_EVENT, "hex")))).toEqual(
      Uint8Array.from(Buffer.from(REAL_EVENT, "hex")),
    );
    expect(resolveEventIn(tx(base58(Buffer.from(REAL_EVENT, "hex"))), MARKET)).toBe(10_000);
  });

  it("reads a NO payout, and ignores other markets, other programs and failed transactions", () => {
    expect(resolveEventIn(tx(event(MARKET, 0)), MARKET)).toBe(0);
    expect(resolveEventIn(tx(event(OTHER, 10_000)), MARKET)).toBeNull();
    expect(resolveEventIn(tx(event(MARKET, 10_000), SIGNER), MARKET)).toBeNull();
    expect(
      resolveEventIn(tx(event(MARKET, 10_000), undefined, { InstructionError: [0, 1] }), MARKET),
    ).toBeNull();
    expect(resolveEventIn(null, MARKET)).toBeNull();
  });

  it("finds World behind an address lookup table", () => {
    const t = tx(event(MARKET, 10_000));
    t.transaction.message.accountKeys = [SIGNER, MARKET];
    const v0 = {
      ...t,
      meta: {
        ...t.meta,
        loadedAddresses: { writable: [], readonly: ["prediCtPZCttYMvm2W3PtxmMxLmT1dtN7riU6Cxh6tM"] },
      },
    };
    expect(resolveEventIn(v0, MARKET)).toBe(10_000);
  });

  it("walks the market's history to the resolve transaction and keeps its exact body", async () => {
    const rpc = (result: unknown) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
    const resolveBody = JSON.stringify({ jsonrpc: "2.0", id: 1, result: tx(event(MARKET, 0)) });
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        rpc([
          { signature: "close", err: null },
          { signature: "bad", err: {} },
          { signature: "res", err: null },
        ]),
      )
      .mockResolvedValueOnce(rpc(tx(base58(Buffer.from("e445a52e51cb9a1d00", "hex")))))
      .mockResolvedValueOnce(new Response(resolveBody));
    const r = await readWorldResolution("https://rpc.test/?api_key=secret", MARKET);
    expect(r).toEqual({
      worldMarket: MARKET,
      payoutBps: 0,
      signature: "res",
      slot: 477819600,
      body: resolveBody,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("names only the RPC host in errors, never its key", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("", { status: 429 }));
    await expect(rpcCall("https://rpc.test/?api_key=secret", "getTransaction", [])).rejects.toThrow(
      /^429 from getTransaction on rpc\.test$/,
    );
  });
});
