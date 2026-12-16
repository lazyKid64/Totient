// Byte-exact encoders shared with the Gno realms. Every field is prefixed
// with its length as 2 bytes big-endian; integers are 8 bytes big-endian.
// vectors.json (from tools/gen_web_vectors.py) pins these to the realm code.
import { sha256 } from "@noble/hashes/sha2.js";

const utf8 = new TextEncoder();

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function field(b: Uint8Array | string): Uint8Array {
  const bytes = typeof b === "string" ? utf8.encode(b) : b;
  if (bytes.length > 0xffff) throw new Error("field longer than 65535 bytes");
  const out = new Uint8Array(2 + bytes.length);
  out[0] = bytes.length >> 8;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

export function u64(n: number | bigint): Uint8Array {
  const v = BigInt(n);
  if (v < BigInt(0) || v > BigInt("18446744073709551615")) throw new Error("u64 out of range");
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, v, false);
  return out;
}

export function b64url(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function toHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function fromHex(h: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})*$/.test(h)) throw new Error("not lowercase hex");
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}

/** The nonce Google must sign: binds chain, login realm, session key and expiry. */
export function loginNonce(chainId: string, realm: string, sessionPub: Uint8Array, sessionExpiry: number): string {
  if (sessionPub.length !== 32) throw new Error("session key must be 32 bytes");
  return b64url(sha256(concat([field("totient/v1/nonce"), field(chainId), field(realm), field(sessionPub), field(u64(sessionExpiry))])));
}

/** The bytes a session key signs for Authorize. callerRealm is "" for a direct call. */
/** The domain tag a login realm version signs actions under. */
export function actionTag(loginRealm: string): string {
  return loginRealm.endsWith("/v1") ? "totient/v1/action" : "totient/v2/action";
}

export function actionMessage(chainId: string, loginRealm: string, callerRealm: string, action: string, seq: number | bigint): Uint8Array {
  // Each login realm version signs under its own tag.
  const tag = actionTag(loginRealm);
  return concat([field(tag), field(chainId), field(loginRealm), field(callerRealm), field(action), field(u64(seq))]);
}

/** The on-chain identity of a Google account for one client ID (hex). */
export function identityOf(issuer: string, aud: string, sub: string): string {
  return toHex(sha256(concat([field("totient/v1/id"), field(issuer), field(aud), field(sub)])));
}

/** The action string poll.Vote passes to Authorize (poll.VoteAction). */
export function voteAction(pollId: number, option: number): string {
  return `vote:${pollId}:${option}`;
}

/** Canonical action strings passed to totient.Authorize by totient/account. */
export function sendAccountAction(to: string, amountUgnot: number): string {
  return `account:send:${to}:${amountUgnot}`;
}

export function transferAccountAction(toIdentity: string, amountUgnot: number): string {
  return `account:pay:${toIdentity}:${amountUgnot}`;
}

// Claim links (totient/account v2). The link key signs claimMessage for the
// identity that claims, so nobody who sees the claim can redirect the gift.
export function claimAction(linkPub: string): string {
  return `account:claim:${linkPub}`;
}

export function giftAction(linkPub: string, amountUgnot: number, ttlSeconds: number): string {
  return `account:gift:${linkPub}:${amountUgnot}:${ttlSeconds}`;
}

export function cancelGiftAction(linkPub: string): string {
  return `account:ungift:${linkPub}`;
}

export function claimMessage(chainId: string, accountRealm: string, linkPub: string, identity: string): Uint8Array {
  return concat([field("totient/account/claim"), field(chainId), field(accountRealm), field(linkPub), field(identity)]);
}
