import { describe, expect, it } from "vitest";
import { fundingText, isSolRoom, markText, oiText, parseMarket } from "./phoenix";

// Trimmed from GET perp-api.phoenix.trade/v1/view/market/SOL, 6 Dec 2026.
const body = {
  slot: 478031085,
  market: {
    symbol: "SOL",
    marketStatus: "active",
    markPrice: { price: 59.48, slot: 478031085 },
    currentFundingRatePercentage: 0.0013449899125756557,
    fundingIntervalSeconds: 3600,
    openInterest: { value: 2546885, decimals: 2, ui: "25468.85" },
  },
};

describe("parseMarket", () => {
  it("reads mark, funding and open interest", () => {
    const p = parseMarket(body);
    expect(p).toEqual({
      mark: 59.48,
      fundingPct: 0.0013449899125756557,
      fundingIntervalS: 3600,
      openInterest: 25468.85,
      active: true,
    });
    expect(markText(p)).toBe("$59.48");
    expect(fundingText(p)).toBe("+0.0013%");
    expect(oiText(p)).toBe("25,469 SOL");
    expect(fundingText({ ...p, fundingPct: -0.02 })).toBe("−0.0200%");
  });

  it("rejects a body without the market", () => {
    expect(() => parseMarket({ slot: 1 })).toThrow();
  });
});

describe("isSolRoom", () => {
  const room = (title: string, priceSource: "pyth" | "kalshi" = "pyth") => ({
    priceSource,
    market: { title } as never,
  });
  it("matches SOL Up rooms only", () => {
    expect(isSolRoom(room("SOL Up 03:00–04:00 UTC"))).toBe(true);
    expect(isSolRoom(room("BTC Up 03:00–04:00 UTC"))).toBe(false);
    expect(isSolRoom(room("SOLANA game", "kalshi"))).toBe(false);
    expect(isSolRoom(room("Solstice Over 5.5"))).toBe(false);
  });
});
