import { PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { callMessage, claimHash } from "./message";
import { forecasterPda, roomPda } from "./pda";

const key = (b: number) => new PublicKey(new Uint8Array(32).fill(b));
const base = {
  genesisHash: key(1).toBase58(),
  programId: key(2),
  room: key(3),
  pBps: 6300,
  claim: "Starting lineup posted; their center is out.",
  nonce: 1_765_000_000_000n,
  expiry: 1_765_000_600,
};

// Same string as message_matches_the_sdk_golden in programs/channels/src/message.rs.
const GOLDEN =
  "channels:v1|4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi|8qbHbw2BbbTHBW1sbeqakYXVKRQM8Ne7pLK7m6CVfeR|CktRuQ2mttgRGkXJtyksdKHjUdc2C4TgDzyB98oEzy8|6300|5e04f6bf33fce832cc4079aacfa12306ff632db243f5b93abeba6f0a8c8e5d68|1765000000000|1765000600";

describe("call message", () => {
  it("matches the program byte for byte", () => {
    expect(callMessage(base)).toBe(GOLDEN);
  });

  it("hashes the claim as in docs/spec/message.md", () => {
    const hex = Array.from(claimHash(base.claim), (b) => b.toString(16).padStart(2, "0")).join("");
    expect(hex).toBe("5e04f6bf33fce832cc4079aacfa12306ff632db243f5b93abeba6f0a8c8e5d68");
  });

  it("hashes an empty claim", () => {
    expect(callMessage({ ...base, claim: "" })).toContain(
      "|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|",
    );
  });

  it("refuses values the program would refuse", () => {
    expect(() => callMessage({ ...base, pBps: 10_001 })).toThrow(RangeError);
    expect(() => callMessage({ ...base, pBps: 1.5 })).toThrow(RangeError);
    expect(() => callMessage({ ...base, claim: "x".repeat(141) })).toThrow(RangeError);
    expect(() => callMessage({ ...base, nonce: -1n })).toThrow(RangeError);
    expect(() => callMessage({ ...base, genesisHash: "not-base58!" })).toThrow();
  });
});

describe("addresses", () => {
  it("derive from the spec seeds", () => {
    const program = new PublicKey("2hS93vukvd93iA13Ve9VtL2Vd1JMQk7oaCy3Ki8pomnD");
    const market = key(7);
    const [room] = PublicKey.findProgramAddressSync([Buffer.from("room"), market.toBytes()], program);
    expect(roomPda(program, market).equals(room)).toBe(true);
    const [fc] = PublicKey.findProgramAddressSync([Buffer.from("fc"), key(8).toBytes()], program);
    expect(forecasterPda(program, key(8)).equals(fc)).toBe(true);
  });
});
