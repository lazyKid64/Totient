import { beforeAll, describe, expect, it } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from "jose";
import { CHAIN_ID, CLIENT_ID, REALMS } from "./config";
import { fromHex, loginNonce } from "./encoding";
import { LoginRejected, precheckLogin } from "./verify";

const NOW = 1_797_000_000;
const PUB = "ab".repeat(32);
const EXP = NOW + 1800;
let keys: JWTVerifyGetKey;
let priv: CryptoKey;
let otherPriv: CryptoKey;

beforeAll(async () => {
  const a = await generateKeyPair("RS256", { modulusLength: 2048 });
  const b = await generateKeyPair("RS256", { modulusLength: 2048 });
  priv = a.privateKey;
  otherPriv = b.privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(a.publicKey)), kid: "k1", alg: "RS256" }] });
});

function sign(claims: Record<string, unknown> = {}, key = priv, kid = "k1") {
  return new SignJWT({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "110169484474386276334",
    iat: NOW - 100,
    exp: NOW + 3500,
    nonce: loginNonce(CHAIN_ID, REALMS.login, fromHex(PUB), EXP),
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid, typ: "JWT" })
    .sign(key);
}

const check = (t: string, pub = PUB, exp = EXP) => precheckLogin(t, pub, exp, NOW, keys);

describe("relayer precheck", () => {
  it("accepts a bound token", async () => {
    expect(await check(await sign())).toEqual({ kid: "k1", sub: "110169484474386276334", tokenExp: NOW + 3500 });
  });
  it("rejects a token bound to another session key or expiry", async () => {
    const t = await sign();
    await expect(check(t, "22".repeat(32))).rejects.toThrow(/nonce/);
    await expect(check(t, PUB, EXP - 1)).rejects.toThrow(/nonce/);
  });
  it("rejects a token for another app, issuer or signer", async () => {
    await expect(check(await sign({ aud: "someone-else" }))).rejects.toThrow(LoginRejected);
    await expect(check(await sign({ iss: "https://evil.example" }))).rejects.toThrow(LoginRejected);
    await expect(check(await sign({}, otherPriv))).rejects.toThrow(LoginRejected);
  });
  it("rejects expired tokens and bad session shapes", async () => {
    const t = await sign();
    await expect(precheckLogin(t, PUB, EXP, NOW + 4000, keys)).rejects.toThrow(LoginRejected);
    await expect(check(t, PUB.toUpperCase())).rejects.toThrow(/hex/);
    await expect(check(t, PUB, NOW)).rejects.toThrow(/hour/);
    await expect(check(t, PUB, NOW + 3601)).rejects.toThrow(/hour/);
    await expect(check("a.b.c")).rejects.toThrow(/malformed/);
  });
});
