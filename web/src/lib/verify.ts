import "server-only";
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, type JWTVerifyGetKey } from "jose";
import { CHAIN_ID, CLIENT_ID, GOOGLE_ISSUERS, GOOGLE_JWKS_URL, MAX_SESSION_SECONDS, REALMS } from "./config";
import { fromHex, loginNonce } from "./encoding";

// The relayer pays for every transaction, so it checks a login off chain
// first. The realm repeats every check on chain; this only avoids paying
// for transactions that would fail.

const jwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URL), { cooldownDuration: 30_000, cacheMaxAge: 6 * 3600_000 });

export const TOKEN_RE = /^[A-Za-z0-9_-]{10,1024}\.[A-Za-z0-9_-]{10,2048}\.[A-Za-z0-9_-]{300,400}$/;
export const PUB_RE = /^[0-9a-f]{64}$/;

export class LoginRejected extends Error {}

export type CheckedLogin = { kid: string; sub: string; tokenExp: number };

export async function precheckLogin(
  token: string,
  pubHex: string,
  sessionExpiry: number,
  now = Math.floor(Date.now() / 1000),
  keys: JWTVerifyGetKey = jwks,
): Promise<CheckedLogin> {
  if (!TOKEN_RE.test(token)) throw new LoginRejected("malformed token");
  if (!PUB_RE.test(pubHex)) throw new LoginRejected("session key must be 64 lowercase hex characters");
  if (!Number.isSafeInteger(sessionExpiry) || sessionExpiry <= now || sessionExpiry > now + MAX_SESSION_SECONDS) {
    throw new LoginRejected("session expiry must be within the next hour");
  }
  const header = decodeProtectedHeader(token);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new LoginRejected("token must be RS256 with a key id");
  let payload;
  try {
    ({ payload } = await jwtVerify(token, keys, {
      algorithms: ["RS256"],
      issuer: [...GOOGLE_ISSUERS],
      audience: CLIENT_ID,
      clockTolerance: 30,
      currentDate: new Date(now * 1000),
    }));
  } catch (e) {
    throw new LoginRejected(`Google token rejected: ${(e as Error).message}`);
  }
  const want = loginNonce(CHAIN_ID, REALMS.login, fromHex(pubHex), sessionExpiry);
  if (payload.nonce !== want) throw new LoginRejected("token nonce does not bind this session key");
  if (typeof payload.exp !== "number" || sessionExpiry > payload.exp) throw new LoginRejected("session cannot outlive the token");
  if (typeof payload.sub !== "string") throw new LoginRejected("token has no subject");
  return { kid: header.kid, sub: payload.sub, tokenExp: payload.exp };
}
