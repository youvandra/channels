// Your Call message, byte for byte as docs/spec/message.md and the program rebuild it.
import { protocol } from "@app/config/constants";
import { sha256 } from "@noble/hashes/sha2.js";
import { PublicKey } from "@solana/web3.js";

export type CallMessage = {
  genesisHash: string;
  programId: PublicKey;
  room: PublicKey;
  pBps: number;
  claim: string;
  nonce: bigint;
  expiry: number;
};

export function claimHash(claim: string): Uint8Array {
  return sha256(new TextEncoder().encode(claim));
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function claimBytes(claim: string): number {
  return new TextEncoder().encode(claim).length;
}

/** The text a wallet signs. Throws on values the program would refuse. */
export function callMessage(m: CallMessage): string {
  if (!Number.isInteger(m.pBps) || m.pBps < 0 || m.pBps > 10_000)
    throw new RangeError("pBps must be 0..10000");
  if (claimBytes(m.claim) > protocol.claimMaxBytes) throw new RangeError("claim is longer than 140 bytes");
  if (m.nonce < 0n || m.nonce > 0xffff_ffff_ffff_ffffn) throw new RangeError("nonce must fit u64");
  // Base58 of the genesis hash, re-encoded so a malformed value fails here rather than on chain.
  const genesis = new PublicKey(m.genesisHash).toBase58();
  return [
    protocol.messageVersion,
    genesis,
    m.programId.toBase58(),
    m.room.toBase58(),
    String(m.pBps),
    hex(claimHash(m.claim)),
    m.nonce.toString(),
    String(m.expiry),
  ].join("|");
}

export function callMessageBytes(m: CallMessage): Uint8Array {
  return new TextEncoder().encode(callMessage(m));
}
