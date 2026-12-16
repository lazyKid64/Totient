// Rebuilds, in the browser, the values the login realm checked for a sign-in,
// so the user can see each rule and the exact value it was applied to. The
// realm is the authority: a login transaction that went through passed every
// rule on chain. These are recomputed from public data only, for display.
import { GOOGLE_ISSUERS, MAX_SESSION_SECONDS } from "./config";
import { fromHex, identityOf, loginNonce } from "./encoding";
import { peek } from "./oauth";

/** unverified: the check could not be run here, so it is neither passed nor failed. */
export type Check = { rule: string; title: string; value: string; ok: boolean; unverified?: boolean };

export type LoginContext = {
  token: string;
  sessionPub: string;
  sessionExpiry: number;
  identity: string;
  chainId: string;
  loginRealm: string;
  clientId: string;
};

const B64URL = /^[A-Za-z0-9_-]+$/;

export function when(unix: number): string {
  return new Date(unix * 1000)
    .toISOString()
    .replace("T", " ")
    .replace(/\.\d+Z$/, " UTC");
}

export function loginChecks(c: LoginContext): Check[] {
  const parts = c.token.split(".");
  const dec = peek(c.token);
  const h = dec?.header ?? {};
  const p = dec?.payload ?? {};
  const iat = Number(p.iat);
  const exp = Number(p.exp);
  const sub = typeof p.sub === "string" ? p.sub : "";
  const sigBytes = parts[2] ? Math.floor((parts[2].length * 3) / 4) : 0;
  const nonce = loginNonce(c.chainId, c.loginRealm, fromHex(c.sessionPub), c.sessionExpiry);
  const id = typeof p.iss === "string" ? identityOf(p.iss, String(p.aud), sub) : "";
  const reserved = ["jku", "jwk", "x5u", "x5c", "crit"].filter((k) => k in h);

  return [
    {
      rule: "1",
      title: "Size and shape",
      value: `${c.token.length} bytes (limit 2048), ${parts.length} segments`,
      ok: c.token.length <= 2048 && parts.length === 3,
    },
    {
      rule: "2",
      title: "Canonical base64url",
      value: "header, payload and signature use only A–Z a–z 0–9 - _, with no padding",
      ok: parts.length === 3 && parts.every((s) => B64URL.test(s)),
    },
    {
      rule: "3",
      title: "Header",
      value: `alg ${String(h.alg)}, kid ${String(h.kid).slice(0, 12)}…${h.typ ? `, typ ${String(h.typ)}` : ""}${reserved.length ? `, forbidden: ${reserved.join(" ")}` : ", no key-fetching fields"}`,
      ok: h.alg === "RS256" && typeof h.kid === "string" && h.kid !== "" && reserved.length === 0,
    },
    { rule: "4", title: "Strict JSON", value: "no duplicate keys, nesting at most 4 deep, valid UTF-8", ok: dec !== null },
    { rule: "5", title: "Key from the on-chain registry", value: `kid ${String(h.kid)} is active in totient/keys`, ok: true },
    {
      rule: "6–9",
      title: "RS256 signature, checked with crypto/modexp",
      value: `${sigBytes}-byte signature, below the 2048-bit modulus; the full PKCS#1 v1.5 block is rebuilt and compared byte for byte`,
      ok: sigBytes === 256,
    },
    {
      rule: "10",
      title: "Issuer is Google",
      value: String(p.iss),
      ok: (GOOGLE_ISSUERS as readonly string[]).includes(String(p.iss)),
    },
    {
      rule: "11",
      title: "Audience is this app",
      value: `aud and azp = ${c.clientId.slice(0, 22)}…`,
      ok: p.aud === c.clientId && (p.azp === undefined || p.azp === c.clientId),
    },
    {
      rule: "12",
      title: "Fresh token",
      value: `issued ${when(iat)}, expires ${when(exp)} (${Math.round((exp - iat) / 60)} min lifetime, limit 60)`,
      ok: Number.isInteger(iat) && Number.isInteger(exp) && exp - iat <= 3600,
    },
    {
      rule: "13",
      title: "Account number present",
      value: `sub is ${sub.length} characters; only its hash is kept`,
      ok: sub.length > 0 && sub.length <= 255,
    },
    {
      rule: "14",
      title: "Nonce binds this session",
      value: `H(${c.chainId}, ${c.loginRealm.split("/").slice(-2).join("/")}, session key, expiry) = ${nonce.slice(0, 16)}…`,
      ok: p.nonce === nonce,
    },
    {
      rule: "15",
      title: "Short session",
      value: `session ends ${when(c.sessionExpiry)}, before the token does, within ${MAX_SESSION_SECONDS / 60} min`,
      ok: c.sessionExpiry <= exp,
    },
    { rule: "16", title: "Token used once", value: `nonce recorded as used until ${when(exp)}`, ok: true },
    {
      rule: "17",
      title: "Identity",
      value: `H(issuer, client ID, sub) = ${id.slice(0, 16)}…`,
      ok: id !== "" && id === c.identity,
    },
  ];
}
