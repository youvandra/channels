import { protocol, relayer } from "@app/config/constants";
import type { CallRequest } from "@app/core/schemas";
import { utils } from "@coral-xyz/anchor";
import { Keypair, PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";
import { describe, expect, it } from "vitest";
import {
  type CallContext,
  callError,
  httpStatus,
  limitError,
  messageOf,
  programErrorName,
  roomError,
  saltedHash,
} from "./relay";

const DEVNET = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const MAINNET = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const programId = new PublicKey("2hS93vukvd93iA13Ve9VtL2Vd1JMQk7oaCy3Ki8pomnD");
const room = Keypair.generate().publicKey.toBase58();
const now = 1_796_500_000;

function signed(wallet: Keypair, over: Partial<CallRequest> = {}, genesisHash = DEVNET): CallRequest {
  const req: CallRequest = {
    authority: wallet.publicKey.toBase58(),
    room,
    pBps: 6300,
    claim: "Starting lineup posted.",
    nonce: 1_796_500_000_000,
    expiry: now + 300,
    signature: "",
    ...over,
  };
  const sig = nacl.sign.detached(messageOf(req, { genesisHash, programId }), wallet.secretKey);
  return { ...req, signature: utils.bytes.bs58.encode(sig) };
}

const ctx = (over: Partial<CallContext> = {}): CallContext => ({
  genesisHash: DEVNET,
  programId,
  now,
  forecaster: null,
  ...over,
});

describe("callError", () => {
  const wallet = Keypair.generate();

  it("accepts a fresh wallet's call", () => {
    expect(callError(signed(wallet), ctx())).toBeNull();
  });

  it("rejects a message signed for another cluster", () => {
    expect(callError(signed(wallet, {}, MAINNET), ctx())).toBe("BadSignature");
  });

  it("rejects a changed field after signing", () => {
    expect(callError({ ...signed(wallet), pBps: 9000 }, ctx())).toBe("BadSignature");
  });

  it("rejects a signature by another wallet", () => {
    const other = signed(Keypair.generate());
    expect(callError({ ...other, authority: wallet.publicKey.toBase58() }, ctx())).toBe("BadSignature");
  });

  it("rejects garbage signatures", () => {
    expect(callError({ ...signed(wallet), signature: "1".repeat(80) }, ctx())).toBe("BadSignature");
  });

  it("rejects a used nonce", () => {
    const req = signed(wallet);
    const f = { lastNonce: BigInt(req.nonce), house: false };
    expect(callError(req, ctx({ forecaster: f }))).toBe("Replay");
    expect(callError(req, ctx({ forecaster: { ...f, lastNonce: BigInt(req.nonce) - 1n } }))).toBeNull();
  });

  it("rejects expired and too far out expiries", () => {
    expect(callError(signed(wallet, { expiry: now - 1 }), ctx())).toBe("Expired");
    expect(callError(signed(wallet, { expiry: now + protocol.sigMaxTtlS + 1 }), ctx())).toBe("Expired");
  });

  it("rejects house keys", () => {
    expect(callError(signed(wallet), ctx({ forecaster: { lastNonce: 0n, house: true } }))).toBe("HouseKey");
  });
});

describe("roomError", () => {
  const open = { status: "open" as const, openTs: now - 100, lockTs: now + 100 };

  it("takes calls between open and lock", () => {
    expect(roomError(open, now)).toBeNull();
    expect(roomError(undefined, now)).toBe("RoomUnknown");
    expect(roomError({ ...open, status: "resolved" }, now)).toBe("RoomNotOpen");
    expect(roomError(open, open.openTs - 1)).toBe("OutsideWindow");
    expect(roomError(open, open.lockTs)).toBe("RoomLocked");
  });
});

describe("limitError", () => {
  const none = { walletRoomRecent: 0, walletToday: 0, ipToday: 0, feeToday: 0 };

  it("applies each limit", () => {
    expect(limitError(none, 10_000)).toBeNull();
    expect(limitError({ ...none, walletRoomRecent: 1 }, 10_000)).toBe("TooSoon");
    expect(limitError({ ...none, walletToday: relayer.perWalletPerDay }, 10_000)).toBe("RateLimited");
    expect(limitError({ ...none, ipToday: relayer.perIpPerDay }, 10_000)).toBe("IpLimited");
    expect(limitError({ ...none, feeToday: relayer.feeCapLamportsPerDay - 9_999 }, 10_000)).toBe(
      "RelayerBusy",
    );
  });

  it("maps limits to 429 and the rest to their status", () => {
    expect(httpStatus("RateLimited")).toBe(429);
    expect(httpStatus("RelayerBusy")).toBe(503);
    expect(httpStatus("RoomUnknown")).toBe(404);
    expect(httpStatus("Replay")).toBe(400);
  });
});

describe("helpers", () => {
  it("reads the Anchor error name from logs", () => {
    expect(
      programErrorName(["Program log: AnchorError occurred. Error Code: TooSoon. Error Number: 6019."]),
    ).toBe("TooSoon");
    expect(programErrorName(["Program log: ok"])).toBeNull();
  });

  it("hashes with the salt", () => {
    expect(saltedHash("a", "w")).not.toBe(saltedHash("b", "w"));
    expect(saltedHash("a", "w")).toMatch(/^[0-9a-f]{64}$/);
  });
});
