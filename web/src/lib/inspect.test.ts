import { describe, expect, it } from "vitest";
import { generateKeyPair, SignJWT } from "jose";
import { CLIENT_ID } from "./config";
import { fromHex, identityOf, loginNonce } from "./encoding";
import { loginChecks } from "./inspect";

const LOGIN = "gno.land/r/nym-totient000/totient/v1";
const PUB = "ab".repeat(32);

async function tok(nonce: string) {
  const { privateKey } = await generateKeyPair("RS256", { modulusLength: 2048 });
  const now = 1_797_000_000;
  return new SignJWT({ iss: "https://accounts.google.com", aud: CLIENT_ID, azp: CLIENT_ID, sub: "42", iat: now, exp: now + 3600, nonce })
    .setProtectedHeader({ alg: "RS256", kid: "k1", typ: "JWT" })
    .sign(privateKey);
}

describe("loginChecks", () => {
  const ctx = { sessionPub: PUB, sessionExpiry: 1_797_001_800, chainId: "dev", loginRealm: LOGIN, clientId: CLIENT_ID };
  const id = identityOf("https://accounts.google.com", CLIENT_ID, "42");

  it("passes every rule for an honest sign-in", async () => {
    const token = await tok(loginNonce("dev", LOGIN, fromHex(PUB), 1_797_001_800));
    const checks = loginChecks({ ...ctx, token, identity: id });
    expect(checks.map((c) => c.rule)).toEqual(["1", "2", "3", "4", "5", "6–9", "10", "11", "12", "13", "14", "15", "16", "17"]);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });

  it("flags a nonce for another session and a different identity", async () => {
    const token = await tok(loginNonce("dev", LOGIN, fromHex("cd".repeat(32)), 1_797_001_800));
    const bad = loginChecks({ ...ctx, token, identity: "00" })
      .filter((c) => !c.ok)
      .map((c) => c.rule);
    expect(bad).toEqual(["14", "17"]);
  });
});
