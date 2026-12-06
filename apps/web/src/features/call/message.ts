// Your Call message in the browser, byte for byte as docs/spec/message.md, the SDK and the
// program build it (the test pins the program's golden string). Kept apart from @app/sdk so the
// app does not ship web3.js for one line of text.
import { protocol } from "@app/config/constants";

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Base58 (Bitcoin alphabet), as Solana writes keys and signatures. */
export function base58(bytes: Uint8Array): string {
  const digits: number[] = [];
  for (const byte of bytes) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) {
      carry += (digits[i] ?? 0) << 8;
      digits[i] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let out = "";
  for (const byte of bytes) {
    if (byte !== 0) break;
    out += "1";
  }
  for (let i = digits.length - 1; i >= 0; i--) out += ALPHABET[digits[i] ?? 0];
  return out;
}

export function claimBytes(claim: string): number {
  return new TextEncoder().encode(claim).length;
}

async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

export type CallFields = {
  genesisHash: string;
  programId: string;
  room: string;
  pBps: number;
  claim: string;
  nonce: number;
  expiry: number;
};

/** The text the wallet signs. Throws on values the program would refuse. */
export async function callMessage(m: CallFields): Promise<string> {
  if (!Number.isInteger(m.pBps) || m.pBps < 0 || m.pBps > 10_000)
    throw new RangeError("pBps must be 0..10000");
  if (claimBytes(m.claim) > protocol.claimMaxBytes) throw new RangeError("claim is longer than 140 bytes");
  if (!Number.isSafeInteger(m.nonce) || m.nonce <= 0)
    throw new RangeError("nonce must be a positive integer");
  return [
    protocol.messageVersion,
    m.genesisHash,
    m.programId,
    m.room,
    String(m.pBps),
    await sha256Hex(m.claim),
    String(m.nonce),
    String(m.expiry),
  ].join("|");
}
