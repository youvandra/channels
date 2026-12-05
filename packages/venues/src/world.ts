// World prediction markets on Solana mainnet, read straight from their accounts (SP1).
import { venues } from "@app/config/constants";
import { type Connection, PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { getJson, rpcCall } from "./http";

/** Byte offsets in a 320-byte World market account (notes from SP1, checked on 10+ markets). */
export const WORLD_LAYOUT = {
  yesMint: 72,
  noMint: 104,
  payoutBps: 184,
  upMarker: 186,
  windowStartMs: 258,
  windowEndMs: 266,
  /** Meaning unknown; 1 on every resolved market seen (SP1 guessed "trading"). */
  flag274: 274,
  resolved: 283,
} as const;

export type WorldMarket = {
  address: string;
  yesMint: string;
  noMint: string;
  /** Raw byte 274 (see WORLD_LAYOUT). */
  flag274: number;
  resolved: boolean;
  /** YES payout in bps once resolved (10000 = YES won). */
  payoutBps: number;
  /** Crypto Up markets carry their window on chain; other markets do not. */
  window: { startMs: number; endMs: number } | null;
};

const DISC = Buffer.from(venues.worldMarketDiscriminator, "hex");
const MS_MIN = 1.7e12;
const MS_MAX = 1.9e12;

export function decodeWorldMarket(address: string, data: Uint8Array): WorldMarket | null {
  const b = Buffer.from(data);
  if (b.length !== venues.worldMarketBytes || !b.subarray(0, 8).equals(DISC)) return null;
  const startMs = Number(b.readBigInt64LE(WORLD_LAYOUT.windowStartMs));
  const endMs = Number(b.readBigInt64LE(WORLD_LAYOUT.windowEndMs));
  const isUp = startMs > MS_MIN && startMs < MS_MAX && endMs > startMs && endMs < MS_MAX;
  return {
    address,
    yesMint: new PublicKey(b.subarray(WORLD_LAYOUT.yesMint, WORLD_LAYOUT.yesMint + 32)).toBase58(),
    noMint: new PublicKey(b.subarray(WORLD_LAYOUT.noMint, WORLD_LAYOUT.noMint + 32)).toBase58(),
    flag274: b[WORLD_LAYOUT.flag274] ?? 0,
    resolved: b[WORLD_LAYOUT.resolved] === 1,
    payoutBps: b.readUInt16LE(WORLD_LAYOUT.payoutBps),
    window: isUp ? { startMs, endMs } : null,
  };
}

/** Every live World market account (one getProgramAccounts call, ~2.6 MB). */
export async function listWorldMarkets(mainnet: Connection): Promise<WorldMarket[]> {
  const accounts = await mainnet.getProgramAccounts(new PublicKey(venues.worldProgram), {
    filters: [{ dataSize: venues.worldMarketBytes }, { memcmp: { offset: 0, bytes: base58(DISC) } }],
  });
  return accounts.flatMap((a) => decodeWorldMarket(a.pubkey.toBase58(), a.account.data) ?? []);
}

export async function readWorldMarket(mainnet: Connection, address: string): Promise<WorldMarket | null> {
  const info = await mainnet.getAccountInfo(new PublicKey(address));
  return info ? decodeWorldMarket(address, info.data) : null;
}

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function base58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = "";
  while (n > 0n) {
    out = ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = `1${out}`;
  }
  return out;
}

export type TokenName = { mint: string; name: string; symbol: string; uri: string };

/** Token-2022 metadata (name, symbol, uri) of YES mints, 100 per RPC call. */
export async function readTokenNames(mainnet: Connection, mints: string[]): Promise<Map<string, TokenName>> {
  const out = new Map<string, TokenName>();
  for (let i = 0; i < mints.length; i += 100) {
    const batch = mints.slice(i, i + 100);
    const res = await mainnet.getMultipleParsedAccounts(batch.map((m) => new PublicKey(m)));
    res.value.forEach((v, j) => {
      const mint = batch[j];
      if (!mint || !v || !("parsed" in v.data)) return;
      const ext = (v.data.parsed?.info?.extensions ?? []) as {
        extension: string;
        state?: Record<string, unknown>;
      }[];
      const meta = ext.find((e) => e.extension === "tokenMetadata")?.state;
      if (meta)
        out.set(mint, { mint, name: String(meta.name), symbol: String(meta.symbol), uri: String(meta.uri) });
    });
  }
  return out;
}

const metadataSchema = z.object({
  name: z.string(),
  symbol: z.string(),
  description: z.string().optional(),
  image: z.string().optional(),
});
export type WorldMetadata = z.infer<typeof metadataSchema> & { league: string | null };

/** Public metadata JSON behind the mint's uri. The image path names the league (`/nhl/…`). */
export async function readWorldMetadata(uri: string): Promise<WorldMetadata> {
  if (!uri.startsWith(`${venues.worldMetadataHost}/`)) throw new Error(`unexpected metadata host: ${uri}`);
  const { json } = await getJson(uri);
  const m = metadataSchema.parse(json);
  return { ...m, league: leagueFromImage(m.image) };
}

export function leagueFromImage(image: string | undefined): string | null {
  const m = image?.match(/^https:\/\/m\.world\.xyz\/([a-z0-9]+)\//);
  return m?.[1] ? m[1].toUpperCase() : null;
}

export function unbase58(s: string): Uint8Array {
  let n = 0n;
  for (const c of s) {
    const v = ALPHABET.indexOf(c);
    if (v < 0) throw new Error(`not base58: ${c}`);
    n = n * 58n + BigInt(v);
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n % 256n));
    n /= 256n;
  }
  for (const c of s) {
    if (c !== "1") break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

/** The parts of a `getTransaction` (encoding "json") result the resolve event needs. */
export type RpcTx = {
  slot: number;
  transaction: { message: { accountKeys: string[] } };
  meta: {
    err: unknown;
    loadedAddresses?: { writable: string[]; readonly: string[] };
    innerInstructions?: { index: number; instructions: { programIdIndex: number; data: string }[] }[] | null;
  } | null;
} | null;

const EVENT_PREFIX = Buffer.from(venues.worldEventTag + venues.worldResolveEvent, "hex");

/**
 * World's resolve event for `market` in one transaction: the YES payout in bps, or null. Only an
 * inner instruction run by the World program counts; emit_cpi lets nobody else write it.
 */
export function resolveEventIn(tx: RpcTx, market: string): number | null {
  if (!tx?.meta || tx.meta.err) return null;
  const keys = [
    ...tx.transaction.message.accountKeys,
    ...(tx.meta.loadedAddresses?.writable ?? []),
    ...(tx.meta.loadedAddresses?.readonly ?? []),
  ];
  for (const group of tx.meta.innerInstructions ?? []) {
    for (const ix of group.instructions) {
      if (keys[ix.programIdIndex] !== venues.worldProgram) continue;
      const d = Buffer.from(unbase58(ix.data));
      if (d.length < 50 || !d.subarray(0, 16).equals(EVENT_PREFIX)) continue;
      if (base58(d.subarray(16, 48)) !== market) continue;
      return d.readUInt16LE(48);
    }
  }
  return null;
}

export type WorldResolution = {
  worldMarket: string;
  payoutBps: number;
  signature: string;
  slot: number;
  /** The getTransaction response, byte for byte: archived, and its sha256 is the snapshot hash. */
  body: string;
};

/**
 * The outcome of a World market from its transaction history: World closes a market account a
 * minute or two after it resolves, so a resolver that missed the account reads it here instead.
 * Newest first; the resolve comes before the redemptions and the close, so a few dozen reads.
 */
export async function readWorldResolution(
  rpcUrl: string,
  market: string,
  limit = 100,
): Promise<WorldResolution | null> {
  const sigs = await rpcCall<{ signature: string; err: unknown }[]>(rpcUrl, "getSignaturesForAddress", [
    market,
    { limit },
  ]);
  for (const s of sigs.json ?? []) {
    if (s.err) continue;
    const tx = await rpcCall<RpcTx>(rpcUrl, "getTransaction", [
      s.signature,
      { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "finalized" },
    ]);
    const payoutBps = resolveEventIn(tx.json, market);
    if (payoutBps !== null && tx.json)
      return { worldMarket: market, payoutBps, signature: s.signature, slot: tx.json.slot, body: tx.body };
  }
  return null;
}
