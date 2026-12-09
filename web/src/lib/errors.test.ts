import { describe, expect, it } from "vitest";
import { realmReason } from "./errors";

describe("realmReason", () => {
  it("finds the realm's message in a node log", () => {
    const log =
      'deliver transaction failed: log:msg:0,success:false,log:--= Error =--\nData: "totient: token already used (rule 16)"\nMsg Traces:';
    expect(realmReason(log)).toBe("totient: token already used (rule 16)");
    expect(realmReason("Data: jwt: nonce does not bind this session (rule 14)\n")).toBe("jwt: nonce does not bind this session (rule 14)");
  });
  it("falls back to a generic reason", () => {
    expect(realmReason("gas used exceeds out of gas")).toBe("out of gas");
    expect(realmReason("")).toBe("the chain refused the transaction");
    expect(realmReason("--= Error =--\nData: something odd happened\nMsg Traces:")).toBe(
      "the chain refused the transaction: something odd happened",
    );
    expect(realmReason("Data: unknown address: g1abc")).toMatch(/does not exist/);
    expect(realmReason("unauthorized error: wrong sequence")).toMatch(/sequence/);
  });
});
