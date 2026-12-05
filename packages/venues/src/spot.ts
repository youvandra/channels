// Fair value for World crypto Up markets (D5): P(price at window end > price at window start)
// under a lognormal walk, from spot now, the window's opening price and a fixed volatility.
// With PYTH_API_KEY set, spot and the window open both come from Pyth Hermes (the source
// scoring.md names); without it, from Coinbase Exchange's public API.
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

type PythUpdate = { parsed: { price: { price: string; expo: number; publish_time: number } }[] };

function pythKey(): string | undefined {
  return process.env.PYTH_API_KEY || undefined;
}

/** Hermes takes the key as a bearer token; a missing or unentitled key answers 401/403. */
async function readPyth(asset: UpAsset, path: string, key: string): Promise<SpotQuote> {
  const url = `${venues.pythHermesApi}/v2/updates/price/${path}?ids%5B%5D=${venues.pythFeeds[asset]}&parsed=true`;
  const fetched = await getJson<PythUpdate>(url, { authorization: `Bearer ${key}` });
  const p = fetched.json.parsed?.[0]?.price;
  if (!p) throw new Error(`no Pyth price for ${asset}`);
  return { price: Number(p.price) * 10 ** p.expo, fetched };
}

export async function readSpot(asset: UpAsset): Promise<SpotQuote> {
  const key = pythKey();
  if (key) return readPyth(asset, "latest", key);
  const fetched = await getJson<{ price: string }>(`${venues.coinbaseApi}/products/${product(asset)}/ticker`);
  return { price: Number(fetched.json.price), fetched };
}

/**
 * Price at the window start (unix seconds): the Pyth update published at `startS` when a key
 * is set, else the opening price of the Coinbase 1-minute candle that starts at `startS`.
 */
export async function readWindowOpen(asset: UpAsset, startS: number): Promise<SpotQuote> {
  const key = pythKey();
  if (key) return readPyth(asset, String(startS), key);
  const url = `${venues.coinbaseApi}/products/${product(asset)}/candles?granularity=60&start=${startS}&end=${startS + 60}`;
  const fetched = await getJson<[number, number, number, number, number, number][]>(url);
  const candle = fetched.json.find((c) => c[0] === startS);
  if (!candle) throw new Error(`no ${asset} candle at ${startS} yet`);
  return { price: candle[3], fetched };
}

/** Closes of the last `minutes` one-minute candles ending at `endS`, oldest first (Coinbase Exchange). */
export async function readCloses(asset: UpAsset, endS: number, minutes: number): Promise<number[]> {
  const start = endS - minutes * 60;
  const url = `${venues.coinbaseApi}/products/${product(asset)}/candles?granularity=60&start=${start}&end=${endS}`;
  const { json } = await getJson<[number, number, number, number, number, number][]>(url);
  return [...json].sort((a, b) => a[0] - b[0]).map((c) => c[4]);
}
