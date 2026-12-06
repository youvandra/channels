// Phoenix SOL perp numbers for the card in SOL rooms. Read straight from Phoenix's public API
// (CORS open); nothing here is scored or stored.
import { venues } from "@app/config/constants";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Room } from "../../lib/api";

const market = z.object({
  market: z.object({
    symbol: z.string(),
    marketStatus: z.string(),
    markPrice: z.object({ price: z.number() }),
    currentFundingRatePercentage: z.number(),
    fundingIntervalSeconds: z.number(),
    openInterest: z.object({ ui: z.coerce.number() }),
  }),
});

export type PhoenixMarket = {
  mark: number;
  fundingPct: number;
  fundingIntervalS: number;
  openInterest: number;
  active: boolean;
};

export function parseMarket(body: unknown): PhoenixMarket {
  const m = market.parse(body).market;
  return {
    mark: m.markPrice.price,
    fundingPct: m.currentFundingRatePercentage,
    fundingIntervalS: m.fundingIntervalSeconds,
    openInterest: m.openInterest.ui,
    active: m.marketStatus === "active",
  };
}

/** Crypto Up rooms on SOL: priced from spot, titled "SOL Up 03:00–04:00 UTC". */
export function isSolRoom(r: Pick<Room, "priceSource" | "market">): boolean {
  return r.priceSource === "pyth" && /^SOL\b/.test(r.market.title);
}

export const phoenixSolUrl = `${venues.phoenixApp}/SOL`;

export function usePhoenixSol(enabled: boolean) {
  return useQuery({
    queryKey: ["phoenix", "SOL"],
    queryFn: async () => {
      const res = await fetch(`${venues.phoenixApi}/v1/view/market/SOL`, {
        headers: { accept: "application/json" },
      });
      if (!res.ok) throw new Error(`phoenix ${res.status}`);
      return parseMarket(await res.json());
    },
    enabled,
    refetchInterval: 15_000,
    retry: 1,
  });
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export const markText = (p: PhoenixMarket) => usd.format(p.mark);
/** Funding per interval in percent; four decimals because a 1 h rate is usually tiny. */
export const fundingText = (p: PhoenixMarket) =>
  `${p.fundingPct >= 0 ? "+" : "−"}${Math.abs(p.fundingPct).toFixed(4)}%`;
export const oiText = (p: PhoenixMarket) => `${whole.format(p.openInterest)} SOL`;
