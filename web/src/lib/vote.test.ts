import { describe, expect, it } from "vitest";
import { parseVote, VoteRejected } from "./vote";

const ok = { pollId: 1, option: 0, sessionPub: "ab".repeat(32), seq: 0, sig: "cd".repeat(64) };

describe("parseVote", () => {
  it("accepts a well-formed vote", () => {
    expect(parseVote(ok)).toEqual(ok);
  });
  it("rejects bad fields", () => {
    for (const bad of [
      null,
      { ...ok, pollId: 0 },
      { ...ok, pollId: 1.5 },
      { ...ok, option: 8 },
      { ...ok, option: -1 },
      { ...ok, sessionPub: "AB".repeat(32) },
      { ...ok, seq: -1 },
      { ...ok, seq: "0" },
      { ...ok, sig: "cd".repeat(63) },
    ]) {
      expect(() => parseVote(bad), JSON.stringify(bad)).toThrow(VoteRejected);
    }
  });
});
