// Re-checks a Totient login transaction in the browser, from raw bytes.
//
// The server only relays two public things: the transaction bytes the node
// stored, and the key modulus the registry holds. Neither has to be trusted:
// the bytes must hash to the transaction hash the user typed, and the modulus
// is compared with the key Google itself publishes, fetched by the browser
// straight from Google. Everything else (decoding, the RS256 signature, the
// numbered rules) runs here.
import { decodeTxMessages } from "@gnolang/gno-js-client";
import { Tx } from "@gnolang/tm2-js-client";
import { CLIENT_ID, LINK_SUFFIX, MAX_SESSION_SECONDS } from "./config";
import { b64url, fromHex, toHex } from "./encoding";
import { loginChecks, when, type Check } from "./inspect";

// The login realm allows a token issued up to this many seconds in the future (p/jwt MaxClockSkew).
const MAX_CLOCK_SKEW = 60;
import { peek } from "./oauth";

/** A transaction hash as hex (64 chars) or base64 / base64url (43-44 chars), as lowercase hex. */
export function normalizeHash(input: string): string | null {
  const s = input.trim();
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(s)) return s.replace(/^0x/, "").toLowerCase();
  if (/^[A-Za-z0-9+/_-]{43}=?$/.test(s)) {
    const b64 = s.replace(/-/g, "+").replace(/_/g, "/").replace(/=?$/, "=");
    try {
      const bin = atob(b64);
      if (bin.length !== 32) return null;
      return toHex(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    } catch {
      return null;
    }
  }
  return null;
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function sha256Hex(b: Uint8Array): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource)));
}

export type LoginCall = {
  func: "Login" | "LinkWallet";
  pkgPath: string;
  caller: string;
  token: string;
  sessionPub: string;
  sessionExpiry: number;
};

/** Finds the Totient Login or LinkWallet call in raw transaction bytes. */
export function decodeLoginCall(txBytes: Uint8Array): LoginCall {
  const tx = Tx.decode(txBytes);
  const msgs = decodeTxMessages(tx.messages) as Record<string, unknown>[];
  const seen: string[] = [];
  for (const m of msgs) {
    if (m["@type"] === "/vm.m_call") seen.push(`${String(m.func)} on ${String(m.pkg_path)}`);
    else seen.push(String(m["@type"]).replace(/^\//, ""));
    const func = m.func;
    const pkg = String(m.pkg_path ?? "");
    if (m["@type"] !== "/vm.m_call" || (func !== "Login" && func !== "LinkWallet")) continue;
    if (!/\/totient\/v[12]$/.test(pkg)) continue;
    const args = (m.args as string[] | null) ?? [];
    if (args.length !== 3) continue;
    const exp = Number(args[2]);
    if (!Number.isSafeInteger(exp)) continue;
    return { func, pkgPath: pkg, caller: String(m.caller ?? ""), token: args[0], sessionPub: args[1], sessionExpiry: exp };
  }
  throw new Error(
    `This transaction is ${seen.length ? seen.join(", ") : "empty"}, not a sign-in. This page checks Totient sign-ins (Login or LinkWallet); a vote or guestbook entry is checked on chain by Authorize, and its signer shows on the public proof page.`,
  );
}

function b64urlToBytes(s: string): Uint8Array {
  return base64ToBytes(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
}

/** Verifies an RS256 JWT signature with WebCrypto against a raw 2048-bit modulus (e = 65537). */
export async function verifyRs256(token: string, modulus: Uint8Array): Promise<boolean> {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: b64url(modulus), e: "AQAB", alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signed = new TextEncoder().encode(parts[0] + "." + parts[1]);
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]) as BufferSource, signed as BufferSource);
}

/** The modulus Google publishes for kid, as hex, or null if Google no longer lists it. */
export function googleModulus(jwks: { keys?: { kid?: string; n?: string }[] }, kid: string): string | null {
  const k = jwks.keys?.find((x) => x.kid === kid);
  return k?.n ? toHex(b64urlToBytes(k.n)) : null;
}

/** Strips the leading zero bytes some encoders add, so two moduli compare by value. */
function trimHex(h: string): string {
  return h.toLowerCase().replace(/^(00)+/, "");
}

export type Verdict = {
  call: LoginCall;
  kid: string;
  hashMatches: boolean;
  signatureValid: boolean;
  googleMatch: "match" | "mismatch" | "unlisted" | "unavailable";
  checks: Check[];
};

/** Runs every browser-side check on a login transaction. */
export async function checkLogin(opts: {
  hashHex: string;
  txBytes: Uint8Array;
  chainId: string;
  identity: string;
  chainModulusHex: string;
  googleModulusHex: string | null | undefined;
  /** Unix seconds of the block that holds the transaction, if known. */
  blockTime?: number | null;
}): Promise<Verdict> {
  const hashMatches = (await sha256Hex(opts.txBytes)) === opts.hashHex;
  const call = decodeLoginCall(opts.txBytes);
  const kid = String(peek(call.token)?.header.kid ?? "");
  const signatureValid = /^[0-9a-f]{512}$/.test(trimHex(opts.chainModulusHex).padStart(512, "0"))
    ? await verifyRs256(call.token, fromHex(trimHex(opts.chainModulusHex).padStart(512, "0"))).catch(() => false)
    : false;
  const googleMatch =
    opts.googleModulusHex === undefined
      ? "unavailable"
      : opts.googleModulusHex === null
        ? "unlisted"
        : trimHex(opts.googleModulusHex) === trimHex(opts.chainModulusHex)
          ? "match"
          : "mismatch";
  const nonceRealm = call.func === "LinkWallet" ? call.pkgPath + LINK_SUFFIX + call.caller : call.pkgPath;
  const checks = loginChecks({
    token: call.token,
    sessionPub: call.sessionPub,
    sessionExpiry: call.sessionExpiry,
    identity: opts.identity,
    chainId: opts.chainId,
    loginRealm: nonceRealm,
    clientId: CLIENT_ID,
  }).map((c) => {
    if (c.rule === "5") {
      return {
        ...c,
        title: "Key from the on-chain registry",
        value: `kid ${kid.slice(0, 12)}… modulus read from the registry; Google's own list: ${googleMatch}`,
        ok: googleMatch !== "mismatch",
        unverified: googleMatch === "unlisted" || googleMatch === "unavailable",
      };
    }
    const tok = peek(call.token)?.payload ?? {};
    const iat = Number(tok.iat);
    const exp = Number(tok.exp);
    const now = opts.blockTime;
    if (c.rule === "12") {
      if (!now) return { ...c, value: `${c.value}; block time unknown, so not compared`, unverified: true };
      return {
        ...c,
        value: `block time ${when(now)}: token issued ${when(iat)}, expires ${when(exp)} (${Math.round((exp - iat) / 60)} min lifetime, limit 60)`,
        ok: c.ok && now < exp && iat <= now + MAX_CLOCK_SKEW,
      };
    }
    if (c.rule === "15") {
      if (!now) return { ...c, value: `${c.value}; block time unknown, so not compared`, unverified: true };
      return {
        ...c,
        value: `session ends ${when(call.sessionExpiry)}, ${Math.round((call.sessionExpiry - now) / 60)} min after the block, not after the token`,
        ok: c.ok && call.sessionExpiry > now && call.sessionExpiry <= now + MAX_SESSION_SECONDS,
      };
    }
    if (c.rule === "16") {
      return {
        ...c,
        value: "the chain accepted this transaction, so the token's nonce was unused; sending the same token again fails",
        ok: true,
      };
    }
    if (c.rule === "6–9") {
      return {
        ...c,
        title: "RS256 signature, re-verified in this browser",
        value: signatureValid ? "valid (WebCrypto, RSASSA-PKCS1-v1_5 SHA-256)" : "INVALID",
        ok: signatureValid,
      };
    }
    return c;
  });
  return { call, kid, hashMatches, signatureValid, googleMatch, checks };
}
