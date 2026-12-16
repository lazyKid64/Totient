import { describe, expect, it } from "vitest";
import { type IndexedTx, parseHistory } from "./history";

const REALM = "gno.land/r/nym-totient000/totient/account/v2";
const me = "aa".repeat(32);
const friend = "bb".repeat(32);
const link = "cc".repeat(32);
const g1 = "g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr";
const hash = "Z1EfbV9wo8UyZN5+k5+tTb/K9Wg78zKv4nRroZtR8aI=";

const ev = (type: string, attrs: Record<string, string>, pkg_path = REALM) => ({
  type,
  pkg_path,
  attrs: Object.entries(attrs).map(([key, value]) => ({ key, value })),
});
const tx = (block_height: number, ...events: unknown[]): IndexedTx => ({ hash, block_height, response: { events } });
const one = (e: unknown) => parseHistory([tx(5, e)], REALM, me).map((r) => [r.kind, r.direction, r.amount, r.party]);

describe("parseHistory", () => {
  it("reads every event that moves this identity's balance", () => {
    expect(one(ev("AccountDeposit", { identity: me, from: g1, amount: "250000", balance: "250000" }))).toEqual([
      ["deposit", "in", 250000, g1],
    ]);
    expect(one(ev("AccountSend", { identity: me, to: g1, amount: "7" }))).toEqual([["send", "out", 7, g1]]);
    expect(one(ev("AccountWithdraw", { identity: me, wallet: g1, to: g1, amount: "7" }))).toEqual([["withdraw", "out", 7, g1]]);
    expect(one(ev("AccountTransfer", { from: me, to: friend, amount: "7" }))).toEqual([["paid", "out", 7, friend]]);
    expect(one(ev("AccountTransfer", { from: friend, to: me, amount: "7" }))).toEqual([["received", "in", 7, friend]]);
    expect(one(ev("ClaimCreated", { link, from: me, amount: "7", expires: "9" }))).toEqual([["gift-made", "out", 7, link]]);
    expect(one(ev("ClaimClaimed", { link, identity: me, amount: "7" }))).toEqual([["gift-claimed", "in", 7, link]]);
    expect(one(ev("ClaimCancelled", { link, to: me, amount: "7" }))).toEqual([["gift-returned", "in", 7, link]]);
  });

  it("ignores other people, other realms and other events", () => {
    expect(one(ev("AccountDeposit", { identity: friend, from: g1, amount: "7" }))).toEqual([]);
    expect(one(ev("AccountDeposit", { identity: me, from: g1, amount: "7" }, "gno.land/r/evil/account"))).toEqual([]);
    expect(one(ev("Authorize", { identity: me, amount: "7" }))).toEqual([]);
    expect(one(ev("ClaimCreated", { link, from: g1, amount: "7" }))).toEqual([]);
  });

  it("leaves out anything malformed", () => {
    for (const amount of ["", "0", "-5", "1.5", "1e9", "99999999999999999999"])
      expect(one(ev("AccountDeposit", { identity: me, from: g1, amount })), amount).toEqual([]);
    expect(one(ev("AccountDeposit", { identity: me, from: "<b>x</b>", amount: "7" }))).toEqual([]);
    expect(one(null)).toEqual([]);
    expect(one({})).toEqual([]);
    const good = ev("AccountDeposit", { identity: me, from: g1, amount: "7" });
    expect(parseHistory([{}, { hash: "x", block_height: 5, response: { events: [good] } }, { hash, block_height: 5 }], REALM, me)).toEqual(
      [],
    );
  });

  it("lists the newest block first", () => {
    const d = (n: string) => ev("AccountDeposit", { identity: me, from: g1, amount: n });
    expect(parseHistory([tx(5, d("1")), tx(9, d("2"))], REALM, me).map((r) => r.height)).toEqual([9, 5]);
  });
});
