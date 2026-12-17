import { beforeAll, describe, expect, it } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from "jose";
import { releaseAudience, workflow } from "./repo";
import { precheckRelease, ReleaseRejected } from "./repoverify";

const NOW = 1_797_000_000;
const DIGEST = "ab".repeat(32);
let keys: JWTVerifyGetKey;
let priv: CryptoKey;

beforeAll(async () => {
  const k = await generateKeyPair("RS256", { modulusLength: 2048 });
  priv = k.privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(k.publicKey)), kid: "g1", alg: "RS256" }] });
});

const sign = (claims: Record<string, unknown> = {}) =>
  new SignJWT({
    iss: "https://token.actions.githubusercontent.com",
    aud: releaseAudience("v1", DIGEST),
    jti: "j1",
    repository_id: "1001",
    event_name: "push",
    iat: NOW - 5,
    exp: NOW + 295,
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: "g1", typ: "JWT" })
    .sign(priv);
const check = async (b: Record<string, unknown> = {}, claims: Record<string, unknown> = {}) =>
  precheckRelease({ token: await sign(claims), name: "v1", digest: DIGEST, ...b }, NOW, keys);

describe("release precheck", () => {
  it("accepts a token made for this release", async () => {
    expect(await check()).toMatchObject({ name: "v1", digest: DIGEST, repositoryId: "1001", jti: "j1" });
  });
  it("refuses everything else", async () => {
    const bad: [Record<string, unknown>, Record<string, unknown>][] = [
      [{ name: "v2" }, {}],
      [{ digest: "cd".repeat(32) }, {}],
      [{ name: "a|b" }, {}],
      [{ digest: "XY" }, {}],
      [{ token: 1 }, {}],
      [{}, { iss: "https://accounts.google.com" }],
      [{}, { exp: NOW - 1 }],
      [{}, { event_name: "pull_request_target" }],
      [{}, { aud: releaseAudience("v1", DIGEST, "another-chain") }],
    ];
    for (const [b, c] of bad) await expect(check(b, c)).rejects.toBeInstanceOf(ReleaseRejected);
  });
  it("shows a workflow that builds the same audience", () => {
    expect(workflow("https://x.example", "c1")).toContain('AUD="totient-repo|c1||totient:release:$NAME:$DIGEST"');
    expect(releaseAudience("$NAME", "$DIGEST", "c1")).toBe("totient-repo|c1||totient:release:$NAME:$DIGEST");
  });
});
