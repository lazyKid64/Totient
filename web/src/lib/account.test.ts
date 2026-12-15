import { describe, expect, it } from "vitest";
import { AccountRejected, MAX_SESSION_SPEND, MIN_SEND_UGNOT, parseAccountTx } from "./account";

const g1 = "g1w3hhg6t9de6z6um5wfskuem9wghzut3w8yluyd";
const id = "ab".repeat(32);

const okSend = {
  mode: "send" as const,
  to: g1,
  amount: 50_000,
  sessionPub: "ab".repeat(32),
  seq: 0,
  sig: "cd".repeat(64),
};

const okTransfer = {
  mode: "transfer" as const,
  to: id,
  amount: 50_000,
  sessionPub: "ab".repeat(32),
  seq: 1,
  sig: "ef".repeat(64),
};

describe("parseAccountTx", () => {
  it("accepts valid send and transfer payloads", () => {
    expect(parseAccountTx(okSend)).toEqual(okSend);
    expect(parseAccountTx(okTransfer)).toEqual(okTransfer);
  });

  it("rejects malformed or out-of-range fields", () => {
    for (const bad of [
      null,
      { ...okSend, mode: "burn" },
      { ...okSend, to: id },
      { ...okTransfer, to: g1 },
      { ...okTransfer, to: "AB".repeat(32) },
      { ...okSend, amount: MIN_SEND_UGNOT - 1 },
      { ...okSend, amount: MAX_SESSION_SPEND + 1 },
      { ...okSend, amount: 1.5 },
      { ...okSend, sessionPub: "AB".repeat(32) },
      { ...okSend, seq: -1 },
      { ...okSend, sig: "cd".repeat(63) },
    ]) {
      expect(() => parseAccountTx(bad), JSON.stringify(bad)).toThrow(AccountRejected);
    }
  });
});
