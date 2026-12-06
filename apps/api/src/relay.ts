// POST /calls (docs/spec/api.md, docs/spec/message.md): check a signed Your Call off chain, apply
// the relayer limits, then send the Ed25519 verify and `post_signed` with the relayer paying.
// The program re-checks everything that matters; the checks here only save fees and give the
// user a plain sentence before anything is sent.
import { createHash, createPublicKey, verify } from "node:crypto";
import { relayer as limits, protocol } from "@app/config/constants";
import type { ErrorName } from "@app/core/errors";
import { type CallRequest, callRequest } from "@app/core/schemas";
import { type Db, relayLog, rooms } from "@app/db";
import { callMessageBytes, ForecasterKind, type NoynaClient, type SignedCall } from "@app/sdk";
import { utils } from "@coral-xyz/anchor";
import { type Connection, type Keypair, PublicKey, SendTransactionError, Transaction } from "@solana/web3.js";
import { eq, sql } from "drizzle-orm";

const DAY_S = 86_400;
const ED25519_SPKI = Buffer.from("302a300506032b6570032100", "hex");

export type RoomRow = Pick<typeof rooms.$inferSelect, "status" | "openTs" | "lockTs">;
export type Counts = { walletRoomRecent: number; walletToday: number; ipToday: number; feeToday: number };
export type Reply = {
  status: 200 | 400 | 404 | 429 | 503;
  body: { signature: string } | { error: ErrorName };
};

/** 64 signature bytes from base58, or null. */
function decodeSignature(b58: string): Uint8Array | null {
  try {
    const b = utils.bytes.bs58.decode(b58);
    return b.length === 64 ? b : null;
  } catch {
    return null;
  }
}

function signatureValid(message: Uint8Array, signature: Uint8Array, authority: PublicKey): boolean {
  const key = createPublicKey({
    key: Buffer.concat([ED25519_SPKI, authority.toBuffer()]),
    format: "der",
    type: "spki",
  });
  return verify(null, message, key, signature);
}

/** Why a room takes no call now, or null. Mirrors the program's post checks. */
export function roomError(room: RoomRow | undefined, now: number): ErrorName | null {
  if (!room) return "RoomUnknown";
  if (room.status !== "open") return "RoomNotOpen";
  if (now < room.openTs) return "OutsideWindow";
  if (now >= room.lockTs) return "RoomLocked";
  return null;
}

export type CallContext = {
  genesisHash: string;
  programId: PublicKey;
  now: number;
  /** null when the wallet has never called. */
  forecaster: { lastNonce: bigint; house: boolean } | null;
};

/** The message the wallet must have signed: same bytes the program rebuilds. */
export function messageOf(req: CallRequest, ctx: Pick<CallContext, "genesisHash" | "programId">): Uint8Array {
  return callMessageBytes({
    genesisHash: ctx.genesisHash,
    programId: ctx.programId,
    room: new PublicKey(req.room),
    pBps: req.pBps,
    claim: req.claim,
    nonce: BigInt(req.nonce),
    expiry: req.expiry,
  });
}

/**
 * Off-chain checks of one call, signature first (cheap reject). A message signed for another
 * cluster or program rebuilds to different bytes here, so it fails as BadSignature.
 */
export function callError(req: CallRequest, ctx: CallContext): ErrorName | null {
  const sig = decodeSignature(req.signature);
  if (!sig || !signatureValid(messageOf(req, ctx), sig, new PublicKey(req.authority))) return "BadSignature";
  if (ctx.forecaster?.house) return "HouseKey";
  if (req.expiry < ctx.now || req.expiry > ctx.now + protocol.sigMaxTtlS) return "Expired";
  if (ctx.forecaster && BigInt(req.nonce) <= ctx.forecaster.lastNonce) return "Replay";
  return null;
}

/** Relayer limits (api.md): per wallet and room, per wallet per day, per IP per day, fee cap. */
export function limitError(c: Counts, fee: number): ErrorName | null {
  if (c.walletRoomRecent > 0) return "TooSoon";
  if (c.walletToday >= limits.perWalletPerDay) return "RateLimited";
  if (c.ipToday >= limits.perIpPerDay) return "IpLimited";
  if (c.feeToday + fee > limits.feeCapLamportsPerDay) return "RelayerBusy";
  return null;
}

const LIMITS = new Set<ErrorName>(["TooSoon", "RateLimited", "IpLimited"]);
export function httpStatus(e: ErrorName): Reply["status"] {
  if (e === "RoomUnknown") return 404;
  if (LIMITS.has(e)) return 429;
  if (e === "RelayerBusy" || e === "Paused") return 503;
  return 400;
}

/** Anchor's error name from simulation or transaction logs. */
export function programErrorName(logs: readonly string[] | null | undefined): string | null {
  for (const l of logs ?? []) {
    const m = l.match(/Error Code: (\w+)/);
    if (m) return m[1] ?? null;
  }
  return null;
}

/** Salted sha256 (hex) for wallets and IPs in relay_log; the indexer-side SQL uses the same form. */
export function saltedHash(salt: string, value: string): string {
  return createHash("sha256").update(`${salt}:${value}`).digest("hex");
}

export type RelayerDeps = {
  db: Db;
  client: NoynaClient;
  connection: Connection;
  payer: Keypair;
  salt: string;
  now?: () => number;
};

export class Relayer {
  private genesis: string | null = null;
  private readonly inFlight = new Set<string>();
  private readonly now: () => number;

  constructor(private readonly d: RelayerDeps) {
    this.now = d.now ?? (() => Math.floor(Date.now() / 1000));
  }

  async handle(body: unknown, ip: string): Promise<Reply> {
    const parsed = callRequest.safeParse(body);
    if (!parsed.success) return { status: 400, body: { error: "Unknown" } };
    const req = parsed.data;
    const now = this.now();
    const log = {
      authorityHash: saltedHash(this.d.salt, req.authority),
      room: req.room,
      ts: now,
      ipHash: saltedHash(this.d.salt, ip),
    };
    const reject = async (error: ErrorName): Promise<Reply> => {
      await this.d.db.insert(relayLog).values({ ...log, status: "rejected", error });
      return { status: httpStatus(error), body: { error } };
    };

    const [room] = await this.d.db
      .select({ status: rooms.status, openTs: rooms.openTs, lockTs: rooms.lockTs })
      .from(rooms)
      .where(eq(rooms.address, req.room));
    const re = roomError(room, now);
    if (re) return reject(re);

    const authority = new PublicKey(req.authority);
    const f = await this.d.client.fetchForecaster(authority);
    const ce = callError(req, {
      genesisHash: await this.genesisHash(),
      programId: this.d.client.programId,
      now,
      forecaster: f
        ? { lastNonce: BigInt(f.lastNonce.toString()), house: f.kind === ForecasterKind.House }
        : null,
    });
    if (ce) return reject(ce);

    if (this.inFlight.has(req.authority)) return reject("TooSoon");
    this.inFlight.add(req.authority);
    try {
      return await this.send(req, authority, log, now, reject);
    } finally {
      this.inFlight.delete(req.authority);
    }
  }

  private async send(
    req: CallRequest,
    authority: PublicKey,
    log: { authorityHash: string; room: string; ts: number; ipHash: string },
    now: number,
    reject: (e: ErrorName) => Promise<Reply>,
  ): Promise<Reply> {
    const call: SignedCall = {
      authority,
      pBps: req.pBps,
      claim: req.claim,
      nonce: BigInt(req.nonce),
      expiry: req.expiry,
    };
    const signature = decodeSignature(req.signature) as Uint8Array;
    const ixs = await this.d.client.postSigned(
      this.d.payer.publicKey,
      new PublicKey(req.room),
      call,
      signature,
    );
    const { blockhash, lastValidBlockHeight } = await this.d.connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({ feePayer: this.d.payer.publicKey, blockhash, lastValidBlockHeight }).add(
      ...ixs,
    );
    const fee = (await this.d.connection.getFeeForMessage(tx.compileMessage(), "confirmed")).value ?? 0;

    const le = limitError(await this.counts(log, now), fee);
    if (le) return reject(le);

    tx.sign(this.d.payer);
    let sig: string;
    try {
      sig = await this.d.connection.sendRawTransaction(tx.serialize());
    } catch (e) {
      // Preflight simulation failed: nothing landed and no fee was paid.
      const logs = e instanceof SendTransactionError ? e.logs : null;
      const name = programErrorName(logs);
      console.error(new Date().toISOString(), "relay preflight", name ?? (e as Error).message);
      return reject((name as ErrorName | null) ?? "RelayerBusy");
    }
    const res = await this.d.connection.confirmTransaction(
      { signature: sig, blockhash, lastValidBlockHeight },
      "confirmed",
    );
    if (res.value.err) {
      const got = await this.d.connection.getTransaction(sig, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
      const name = (programErrorName(got?.meta?.logMessages) ?? "Unknown") as ErrorName;
      await this.d.db
        .insert(relayLog)
        .values({ ...log, status: "failed", error: name, feeLamports: fee, signature: sig });
      return { status: httpStatus(name), body: { error: name } };
    }
    await this.d.db.insert(relayLog).values({ ...log, status: "sent", feeLamports: fee, signature: sig });
    console.log(new Date().toISOString(), "relay sent", req.room.slice(0, 8), sig);
    return { status: 200, body: { signature: sig } };
  }

  private async counts(
    log: { authorityHash: string; room: string; ipHash: string },
    now: number,
  ): Promise<Counts> {
    const day = now - (now % DAY_S);
    const recent = now - protocol.minIntervalS;
    const [r] = await this.d.db.execute<{ wr: number; wt: number; it: number; fee: number }>(sql`
      select
        count(*) filter (where authority_hash = ${log.authorityHash} and room = ${log.room}
                           and status = 'sent' and ts > ${recent})::int as wr,
        count(*) filter (where authority_hash = ${log.authorityHash} and status = 'sent' and ts >= ${day})::int as wt,
        count(*) filter (where ip_hash = ${log.ipHash} and ts >= ${day})::int as it,
        coalesce(sum(fee_lamports) filter (where status <> 'rejected' and ts >= ${day}), 0)::int as fee
      from relay_log where ts >= ${Math.min(day, recent)}`);
    return {
      walletRoomRecent: r?.wr ?? 0,
      walletToday: r?.wt ?? 0,
      ipToday: r?.it ?? 0,
      feeToday: r?.fee ?? 0,
    };
  }

  private async genesisHash(): Promise<string> {
    this.genesis ??= await this.d.client.genesisHash();
    return this.genesis;
  }
}
