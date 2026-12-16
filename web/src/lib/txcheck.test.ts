import { describe, expect, it } from "vitest";
import { toHex } from "./encoding";
import fx from "./txcheck.fixture.json";
import { base64ToBytes, checkLogin, decodeLoginCall, googleModulus, normalizeHash, verifyRs256 } from "./txcheck";

// fx is a real Login transaction from a local gnodev chain (scripts/web-e2e.sh,
// v2), signed by the e2e test key e2e-k1, with the modulus read back from the
// registry by Lookup.

describe("normalizeHash", () => {
  it("accepts hex and gnokey's base64", () => {
    const hex = fx.hash;
    const b64 = Buffer.from(hex, "hex").toString("base64");
    expect(normalizeHash(hex.toUpperCase())).toBe(hex);
    expect(normalizeHash("0x" + hex)).toBe(hex);
    expect(normalizeHash(b64)).toBe(hex);
    expect(normalizeHash(b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=$/, ""))).toBe(hex);
  });
  it("refuses anything else", () => {
    for (const bad of ["", "abc", fx.hash.slice(1), "z".repeat(64), "A".repeat(42)]) expect(normalizeHash(bad)).toBeNull();
  });
});

describe("decodeLoginCall", () => {
  it("finds the Login call in raw bytes", () => {
    const c = decodeLoginCall(base64ToBytes(fx.tx));
    expect(c.func).toBe("Login");
    expect(c.pkgPath).toBe("gno.land/r/nym-totient000/totient/v2");
    expect(c.sessionPub).toMatch(/^[0-9a-f]{64}$/);
    expect(c.token.split(".")).toHaveLength(3);
  });
  it("refuses bytes that are not a login", () => {
    expect(() => decodeLoginCall(new Uint8Array([1, 2, 3]))).toThrow();
  });
});

describe("verifyRs256", () => {
  const { token } = decodeLoginCall(base64ToBytes(fx.tx));
  it("accepts the real signature", async () => {
    expect(await verifyRs256(token, Buffer.from(fx.modulus, "hex"))).toBe(true);
  });
  it("rejects a changed payload", async () => {
    const [h, p, s] = token.split(".");
    const flipped = p.slice(0, -2) + (p.at(-2) === "A" ? "B" : "A") + p.at(-1);
    expect(await verifyRs256([h, flipped, s].join("."), Buffer.from(fx.modulus, "hex"))).toBe(false);
  });
  it("rejects another key", async () => {
    const other = Buffer.from(fx.modulus, "hex");
    other[100] ^= 1;
    expect(await verifyRs256(token, other)).toBe(false);
  });
});

describe("checkLogin", () => {
  const identity = /\("([0-9a-f]{64})" string\)/.exec(fx.data)![1];
  const base = { hashHex: fx.hash, txBytes: base64ToBytes(fx.tx), chainId: fx.chainId, identity, chainModulusHex: fx.modulus };
  const googleKeys = { keys: [{ kid: "e2e-k1", n: Buffer.from(fx.modulus, "hex").toString("base64url") }] };

  it("verifies a real login end to end", async () => {
    const v = await checkLogin({ ...base, googleModulusHex: googleModulus(googleKeys, "e2e-k1") });
    expect(v.hashMatches).toBe(true);
    expect(v.signatureValid).toBe(true);
    expect(v.googleMatch).toBe("match");
    const failing = v.checks.filter((c) => !c.ok).map((c) => c.rule);
    // The e2e chain runs under its own client ID, so only the audience rule may differ.
    expect(failing.filter((r) => r !== "11")).toEqual([]);
  });
  it("flags bytes that do not hash to the pasted hash", async () => {
    const v = await checkLogin({ ...base, hashHex: "0".repeat(64), googleModulusHex: undefined });
    expect(v.hashMatches).toBe(false);
    expect(v.googleMatch).toBe("unavailable");
  });
  it("flags a registry key that differs from Google's", async () => {
    const other = Buffer.from(fx.modulus, "hex");
    other[5] ^= 1;
    const v = await checkLogin({ ...base, googleModulusHex: toHex(other) });
    expect(v.googleMatch).toBe("mismatch");
    expect(v.checks.find((c) => c.rule === "5")?.ok).toBe(false);
  });
  it("reports a key Google no longer lists as not checked, not as passed", async () => {
    const v = await checkLogin({ ...base, googleModulusHex: googleModulus({ keys: [] }, "e2e-k1") });
    expect(v.googleMatch).toBe("unlisted");
    expect(v.checks.find((c) => c.rule === "5")?.unverified).toBe(true);
  });
  it("compares token and session times with the block time", async () => {
    const plain = await checkLogin({ ...base, googleModulusHex: undefined });
    expect(plain.checks.find((c) => c.rule === "12")?.unverified).toBe(true);
    const call = plain.call;
    const tok = JSON.parse(Buffer.from(call.token.split(".")[1], "base64url").toString());
    const inside = await checkLogin({ ...base, googleModulusHex: undefined, blockTime: tok.iat + 5 });
    expect(inside.checks.find((c) => c.rule === "12")).toMatchObject({ ok: true });
    expect(inside.checks.find((c) => c.rule === "12")?.unverified).toBeUndefined();
    expect(inside.checks.find((c) => c.rule === "15")?.ok).toBe(true);
    const late = await checkLogin({ ...base, googleModulusHex: undefined, blockTime: tok.exp });
    expect(late.checks.find((c) => c.rule === "12")?.ok).toBe(false);
    expect(late.checks.find((c) => c.rule === "15")?.ok).toBe(false);
    const early = await checkLogin({ ...base, googleModulusHex: undefined, blockTime: tok.iat - 120 });
    expect(early.checks.find((c) => c.rule === "12")?.ok).toBe(false);
  });
});
