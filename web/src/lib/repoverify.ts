import "server-only";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { DIGEST_RE, NAME_RE, releaseAudience } from "./repo";

// Checked off chain first so the relayer does not pay for a release the
// realm would refuse. The realm repeats every check.

const ISSUER = "https://token.actions.githubusercontent.com";
const jwks = createRemoteJWKSet(new URL(process.env.GITHUB_JWKS_URL ?? `${ISSUER}/.well-known/jwks`), {
  cooldownDuration: 30_000,
  cacheMaxAge: 6 * 3600_000,
});
const EVENTS = ["push", "release", "schedule", "workflow_dispatch"];

export class ReleaseRejected extends Error {}

export type CheckedRelease = { token: string; name: string; digest: string; repositoryId: string; jti: string };

export async function precheckRelease(
  b: Record<string, unknown>,
  now = Math.floor(Date.now() / 1000),
  keys: JWTVerifyGetKey = jwks,
): Promise<CheckedRelease> {
  const { token, name, digest } = b;
  if (typeof name !== "string" || !NAME_RE.test(name))
    throw new ReleaseRejected("name must be 1 to 64 letters, digits, dots, dashes or underscores");
  if (typeof digest !== "string" || !DIGEST_RE.test(digest)) throw new ReleaseRejected("digest must be a SHA-256 in lowercase hex");
  if (typeof token !== "string" || token.length > 4096) throw new ReleaseRejected("token is required");
  let p;
  try {
    ({ payload: p } = await jwtVerify(token, keys, {
      algorithms: ["RS256"],
      issuer: ISSUER,
      audience: releaseAudience(name, digest),
      currentDate: new Date(now * 1000),
      requiredClaims: ["jti", "repository_id", "exp"],
    }));
  } catch (e) {
    throw new ReleaseRejected(`GitHub token rejected: ${(e as Error).message}`);
  }
  if (!EVENTS.includes(String(p.event_name)))
    throw new ReleaseRejected("only push, release, schedule and workflow_dispatch runs are accepted");
  return { token, name, digest, repositoryId: String(p.repository_id), jti: String(p.jti) };
}
