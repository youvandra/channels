import { describe, expect, it } from "vitest";
import { base58, callMessage } from "./message";

// Keys filled with 1, 2 and 3: same inputs as packages/sdk/src/message.test.ts.
const base = {
  genesisHash: "4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi",
  programId: "8qbHbw2BbbTHBW1sbeqakYXVKRQM8Ne7pLK7m6CVfeR",
  room: "CktRuQ2mttgRGkXJtyksdKHjUdc2C4TgDzyB98oEzy8",
  pBps: 6300,
  claim: "Starting lineup posted; their center is out.",
  nonce: 1_765_000_000_000,
  expiry: 1_765_000_600,
};

// Same string as message_matches_the_sdk_golden in programs/noyna/src/message.rs.
const GOLDEN =
  "noyna:v1|4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi|8qbHbw2BbbTHBW1sbeqakYXVKRQM8Ne7pLK7m6CVfeR|CktRuQ2mttgRGkXJtyksdKHjUdc2C4TgDzyB98oEzy8|6300|5e04f6bf33fce832cc4079aacfa12306ff632db243f5b93abeba6f0a8c8e5d68|1765000000000|1765000600";

describe("call message", () => {
  it("matches the program byte for byte", async () => {
    expect(await callMessage(base)).toBe(GOLDEN);
  });

  it("hashes an empty claim", async () => {
    expect(await callMessage({ ...base, claim: "" })).toContain(
      "|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|",
    );
  });

  it("refuses values the program would refuse", async () => {
    await expect(callMessage({ ...base, pBps: 10_001 })).rejects.toThrow(RangeError);
    await expect(callMessage({ ...base, pBps: 1.5 })).rejects.toThrow(RangeError);
    await expect(callMessage({ ...base, claim: "é".repeat(71) })).rejects.toThrow(RangeError);
  });
});

describe("base58", () => {
  it("encodes keys as Solana writes them", () => {
    expect(base58(new Uint8Array(32).fill(1))).toBe(base.genesisHash);
    expect(base58(new Uint8Array(32).fill(3))).toBe(base.room);
  });

  it("keeps leading zero bytes", () => {
    expect(base58(new Uint8Array([0, 0, 1]))).toBe("112");
    expect(base58(new Uint8Array(32))).toBe("11111111111111111111111111111111");
  });
});
