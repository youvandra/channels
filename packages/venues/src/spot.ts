// Fair value for World crypto Up markets (D5): P(price at window end > price at window start)
// under a lognormal walk, from spot now, the window's opening price and a fixed volatility.
// Spot comes from Coinbase Exchange (public); Pyth Hermes replaces it when PYTH_API_KEY is set.
import { type UpAsset, venues } from "@app/config/constants";
import { type Fetched, getJson } from "./http";

const YEAR_S = 31_536_000;

/** Standard normal CDF (Abramowitz and Stegun 7.1.26, error < 1.5e-7). */
export function normCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x / Math.SQRT2));
  const poly =
    t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-((x / Math.SQRT2) ** 2));
  return 0.5 * (1 + Math.sign(x) * erf);
}

/** Probability in bps that the window closes above `open`, given `spot` with `secondsLeft` to go. */
export function upFairBps(spot: number, open: number, secondsLeft: number, volAnnual: number): number {
  if (!(spot > 0 && open > 0)) throw new RangeError("prices must be positive");
  if (secondsLeft <= 0) return spot > open ? 10_000 : 0;
  const z = Math.log(spot / open) / (volAnnual * Math.sqrt(secondsLeft / YEAR_S));
  return Math.round(normCdf(z) * 10_000);
}

export type SpotQuote = { price: number; fetched: Fetched<unknown> };

const product = (asset: UpAsset) => `${asset}-USD`;

export async function readSpot(asset: UpAsset): Promise<SpotQuote> {
  const key = process.env.PYTH_API_KEY;
  if (key) {
    const url = `${venues.pythHermesApi}/v2/updates/price/latest?ids%5B%5D=${venues.pythFeeds[asset]}&parsed=true`;
    const fetched = await getJson<{ parsed: { price: { price: string; expo: number } }[] }>(url, {
      "x-api-key": key,
    });
    const p = fetched.json.parsed[0]?.price;
    if (!p) throw new Error(`no Pyth price for ${asset}`);
    return { price: Number(p.price) * 10 ** p.expo, fetched };
  }
  const fetched = await getJson<{ price: string }>(`${venues.coinbaseApi}/products/${product(asset)}/ticker`);
  return { price: Number(fetched.json.price), fetched };
}

/** Opening price of the 1-minute candle that starts at `startS` (unix seconds). */
export async function readWindowOpen(asset: UpAsset, startS: number): Promise<SpotQuote> {
  const url = `${venues.coinbaseApi}/products/${product(asset)}/candles?granularity=60&start=${startS}&end=${startS + 60}`;
  const fetched = await getJson<[number, number, number, number, number, number][]>(url);
  const candle = fetched.json.find((c) => c[0] === startS);
  if (!candle) throw new Error(`no ${asset} candle at ${startS} yet`);
  return { price: candle[3], fetched };
}
