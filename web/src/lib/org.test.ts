import { readFileSync } from "node:fs";
import { ed25519 } from "@noble/curves/ed25519.js";
import { describe, expect, it } from "vitest";
import { fromHex, toHex } from "./encoding";
import { createAction, inviteFragment, invited, inviteMessage, makeInvites, merkle, parseInvite } from "./org";
import { OrgRejected, parseOrg } from "./orgcheck";

// The same fixtures the Gno tests use, so both sides build the same bytes.
const gno = readFileSync("../gno/r/nym-totient000/totient/org/fixtures_test.gno", "utf8");
const fx = (n: string) => new RegExp(`\\b${n}\\s*= "([^"]*)"`).exec(gno)![1];

describe("company votes", () => {
  it("builds the realm's Merkle tree and invite message", () => {
    const pubs = [0, 1, 2, 3, 4].map((i) => fromHex(fx(`fxInv${i}`)));
    const m = merkle(pubs);
    expect(m.root).toBe(fx("fxRoot"));
    expect(m.proofs).toEqual([0, 1, 2, 3, 4].map((i) => fx(`fxProof${i}`)));
    const msg = inviteMessage("dev", "gno.land/r/nym-totient000/totient/org", 1, 1, fx("fxBobID"));
    expect(ed25519.verify(fromHex(fx("fxBobInvite")), msg, pubs[1])).toBe(true);
  });

  it("makes invites that only fit their own place", () => {
    for (const n of [2, 3, 8, 1024]) {
      const { root, keys } = makeInvites(n);
      const pub = ed25519.getPublicKey(fromHex(keys[n - 1].sk));
      expect(invited(root, n, n - 1, pub, keys[n - 1].proof)).toBe(true);
      expect(invited(root, n, n - 2, pub, keys[n - 1].proof)).toBe(false);
      expect(invited(root, n, n, pub, keys[n - 1].proof)).toBe(false);
      const v = { ballot: 7, index: n - 1, ...keys[n - 1] };
      expect(parseInvite(`#${inviteFragment(v)}`)).toEqual(v);
    }
    for (const bad of ["", "#i=1.2", "#i=1.2.abc.def", "#k=" + "a".repeat(64)]) expect(parseInvite(bad)).toBeNull();
  });

  it("commits to every field of a new vote", () => {
    const b = { org: "Acme", question: "Q?", options: ["Yes", "No"], root: "ab".repeat(32), invites: 5, duration: 3600 };
    const seen = [
      b,
      { ...b, org: "Acm" },
      { ...b, question: "eQ?" },
      { ...b, invites: 6 },
      { ...b, duration: 3601 },
      { ...b, root: "ac".repeat(32) },
    ];
    expect(new Set(seen.map(createAction)).size).toBe(seen.length);
  });

  it("refuses malformed requests", () => {
    const signed = { sessionPub: "ab".repeat(32), seq: 0, sig: "cd".repeat(64) };
    const c = {
      mode: "create",
      org: "Acme",
      question: "Q?",
      options: ["Yes", "No"],
      root: "ab".repeat(32),
      invites: 5,
      duration: 3600,
      ...signed,
    };
    expect(parseOrg(c).mode).toBe("create");
    for (const x of [
      { org: " Acme" },
      { org: "A‮B" },
      { question: "a\nb" },
      { options: ["Yes"] },
      { options: ["a|b", "c"] },
      { root: "x" },
      { invites: 1 },
      { invites: 1025 },
      { duration: 1 },
      { sig: "x" },
      { seq: -1 },
      { mode: "x" },
    ])
      expect(() => parseOrg({ ...c, ...x })).toThrow(OrgRejected);
    const v = {
      mode: "vote",
      id: 1,
      option: 0,
      index: 0,
      invitePub: toHex(new Uint8Array(32)),
      proof: "ab".repeat(32),
      inviteSig: "cd".repeat(64),
      ...signed,
    };
    expect(parseOrg(v).mode).toBe("vote");
    for (const x of [
      { id: 0 },
      { option: 8 },
      { index: 1024 },
      { proof: "ab" },
      { proof: "ab".repeat(32 * 11) },
      { invitePub: "z" },
      { inviteSig: "" },
    ])
      expect(() => parseOrg({ ...v, ...x })).toThrow(OrgRejected);
  });
});
