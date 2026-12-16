import "server-only";
import { ed25519 } from "@noble/curves/ed25519.js";
import { ACCOUNT_ENABLED, CHAIN_ID, REALMS } from "./config";
import { accountBalanceOf, accountSessionSpent, claimInfo, claimsBy, readAccountStats, readSession } from "./chain";
import { actionMessage, cancelGiftAction, claimAction, claimMessage, fromHex, giftAction } from "./encoding";
import { AccountRejected } from "./account";
import { PUB_RE } from "./verify";

export type ClaimTxInput =
  | { mode: "claim"; link: string; linkSig: string; sessionPub: string; seq: number; sig: string }
  | { mode: "gift"; link: string; amount: number; ttl: number; sessionPub: string; seq: number; sig: string }
  | { mode: "ungift"; link: string; sessionPub: string; seq: number; sig: string };

const HEX64 = /^[0-9a-f]{64}$/;
const SIG_RE = /^[0-9a-f]{128}$/;
export const MIN_GIFT = 50_000;
export const MAX_GIFT = 5_000_000;
export const MIN_TTL = 3600;
export const MAX_TTL = 30 * 24 * 3600;
export const MAX_OPEN_CLAIMS = 10;

/** Parses and strictly validates a claim-link request body. */
export function parseClaimTx(b: unknown): ClaimTxInput {
  const v = b as Record<string, unknown> | null;
  if (!v || typeof v !== "object") throw new AccountRejected("body must be a JSON object");
  const { mode, link, sessionPub, seq, sig } = v;
  if (mode !== "claim" && mode !== "gift" && mode !== "ungift") throw new AccountRejected("mode must be claim, gift or ungift");
  if (typeof link !== "string" || !HEX64.test(link)) throw new AccountRejected("link key must be 32 bytes of lowercase hex");
  if (typeof sessionPub !== "string" || !PUB_RE.test(sessionPub)) throw new AccountRejected("bad session key");
  if (!Number.isSafeInteger(seq) || (seq as number) < 0) throw new AccountRejected("bad sequence number");
  if (typeof sig !== "string" || !SIG_RE.test(sig)) throw new AccountRejected("signature must be 64 bytes of lowercase hex");
  const base = { link, sessionPub, seq: seq as number, sig };
  if (mode === "claim") {
    if (typeof v.linkSig !== "string" || !SIG_RE.test(v.linkSig))
      throw new AccountRejected("link signature must be 64 bytes of lowercase hex");
    return { mode, ...base, linkSig: v.linkSig };
  }
  if (mode === "gift") {
    const { amount, ttl } = v;
    if (!Number.isSafeInteger(amount) || (amount as number) < MIN_GIFT || (amount as number) > MAX_GIFT) {
      throw new AccountRejected(`a gift must be ${MIN_GIFT} to ${MAX_GIFT} ugnot`);
    }
    if (!Number.isSafeInteger(ttl) || (ttl as number) < MIN_TTL || (ttl as number) > MAX_TTL) {
      throw new AccountRejected("a claim link must last 1 hour to 30 days");
    }
    return { mode, ...base, amount: amount as number, ttl: ttl as number };
  }
  return { mode, ...base };
}

function actionOf(v: ClaimTxInput): string {
  if (v.mode === "claim") return claimAction(v.link);
  if (v.mode === "gift") return giftAction(v.link, v.amount, v.ttl);
  return cancelGiftAction(v.link);
}

/** Off-chain precheck matching totient/account v2, so the relayer never pays
 *  gas for a claim, gift or cancel the realm would refuse. Returns the identity. */
export async function precheckClaimTx(v: ClaimTxInput, now = Math.floor(Date.now() / 1000)): Promise<string> {
  if (!ACCOUNT_ENABLED) throw new AccountRejected("Totient Account is not enabled on this deployment", 503);
  const msg = actionMessage(CHAIN_ID, REALMS.login, REALMS.account, actionOf(v), v.seq);
  if (!ed25519.verify(fromHex(v.sig), msg, fromHex(v.sessionPub))) {
    throw new AccountRejected("session signature does not match this request");
  }
  const [s, stats, info] = await Promise.all([readSession(v.sessionPub), readAccountStats(), claimInfo(v.link)]);
  if (!s) throw new AccountRejected("no session for this key: sign in again", 401);
  if (now >= s.expires) throw new AccountRejected("session expired: sign in again", 401);
  if (s.nextSeq !== v.seq) throw new AccountRejected(`wrong sequence number: expected ${s.nextSeq}`, 409);
  if (stats.openClaims === undefined) throw new AccountRejected("this deployment's account realm has no claim links", 503);

  if (v.mode === "gift") {
    if (info.status !== "none") throw new AccountRejected("this link key was already used", 409);
    const [bal, spent, open] = await Promise.all([accountBalanceOf(s.identity), accountSessionSpent(v.sessionPub), claimsBy(s.identity)]);
    if (v.amount > bal) throw new AccountRejected("insufficient balance", 409);
    if (spent + v.amount > stats.maxSessionSpend) throw new AccountRejected("exceeds 2 GNOT per-session spend cap", 409);
    if (open.length >= MAX_OPEN_CLAIMS) throw new AccountRejected("at most 10 open claim links per sender", 409);
    return s.identity;
  }
  if (info.status !== "open" && info.status !== "expired") {
    if (info.status === "used") throw new AccountRejected("this link was already claimed or cancelled", 409);
    throw new AccountRejected("no gift was ever made for this link", 404);
  }
  const bal = await accountBalanceOf(s.identity);
  if (bal + info.amount > stats.maxBalance) throw new AccountRejected("your balance would pass the 5 GNOT cap: spend some first", 409);
  if (v.mode === "ungift") {
    if (info.sender !== s.identity) throw new AccountRejected("only the account that made this link can cancel it", 403);
    return s.identity;
  }
  if (info.status === "expired" || now >= info.expires) throw new AccountRejected("this claim link has expired", 410);
  if (!ed25519.verify(fromHex(v.linkSig), claimMessage(CHAIN_ID, REALMS.account, v.link, s.identity), fromHex(v.link))) {
    throw new AccountRejected("the link signature does not match this link and account");
  }
  return s.identity;
}

/** The realm function and arguments to relay for a checked request. */
export function relayArgs(v: ClaimTxInput): { fn: string; args: string[] } {
  if (v.mode === "claim") return { fn: "ClaimGift", args: [v.link, v.linkSig, v.sessionPub, String(v.seq), v.sig] };
  if (v.mode === "gift")
    return { fn: "GiftFromAccount", args: [v.link, String(v.amount), String(v.ttl), v.sessionPub, String(v.seq), v.sig] };
  return { fn: "CancelGift", args: [v.link, v.sessionPub, String(v.seq), v.sig] };
}
