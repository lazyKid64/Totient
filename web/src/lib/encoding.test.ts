import { describe, expect, it } from "vitest";
import { ed25519 } from "@noble/curves/ed25519.js";
import v from "./vectors.json";
import {
  actionMessage,
  b64url,
  field,
  fromHex,
  identityOf,
  loginNonce,
  sendAccountAction,
  toHex,
  transferAccountAction,
  u64,
} from "./encoding";

describe("encoders match the realms byte for byte", () => {
  const pub = fromHex(v.pub);

  it("derives the vector public key", () => {
    expect(toHex(ed25519.getPublicKey(fromHex(v.seed)))).toBe(v.pub);
  });

  for (const n of v.nonces) {
    it(`nonce ${n.chain} ${n.realm} ${n.exp}`, () => {
      expect(loginNonce(n.chain, n.realm, pub, n.exp)).toBe(n.nonce);
    });
  }

  for (const a of v.actions) {
    it(`action message ${JSON.stringify(a.action)} seq ${a.seq}`, () => {
      const msg = actionMessage(a.chain, a.login, a.caller, a.action, a.seq);
      expect(toHex(msg)).toBe(a.message);
      expect(toHex(ed25519.sign(msg, fromHex(v.seed)))).toBe(a.sig);
      expect(ed25519.verify(fromHex(a.sig), msg, pub)).toBe(true);
    });
  }

  for (const i of v.identities) {
    it(`identity of sub ${i.sub}`, () => {
      expect(identityOf("https://accounts.google.com", i.aud, i.sub)).toBe(i.identity);
    });
  }
});

describe("encoder edge cases", () => {
  it("rejects bad input", () => {
    expect(() => loginNonce("c", "r", new Uint8Array(31), 1)).toThrow();
    expect(() => u64(-1)).toThrow();
    expect(() => fromHex("ABCD")).toThrow();
    expect(() => fromHex("abc")).toThrow();
    expect(() => field(new Uint8Array(65536))).toThrow();
  });
  it("encodes base64url without padding", () => {
    expect(b64url(new Uint8Array([0xfb, 0xff]))).toBe("-_8");
    expect(toHex(u64(258))).toBe("0000000000000102");
  });
  it("formats account Send and Transfer actions", () => {
    const addr = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5xt3wvz8hh7";
    const id = "c".repeat(64);
    expect(sendAccountAction(addr, 1500000)).toBe(`account:send:${addr}:1500000`);
    expect(transferAccountAction(id, 400000)).toBe(`account:pay:${id}:400000`);
  });
});
