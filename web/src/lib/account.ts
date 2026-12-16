import "server-only";
import { ed25519 } from "@noble/curves/ed25519.js";
import { ACCOUNT_ENABLED, CHAIN_ID, REALMS } from "./config";
import { accountBalanceOf, accountSessionSpent, knownIdentity, readAccountStats, readSession } from "./chain";
import { actionMessage, fromHex, sendAccountAction, transferAccountAction } from "./encoding";
import { PUB_RE } from "./verify";

export class AccountRejected extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export type AccountTxInput = {
  mode: "send" | "transfer";
  to: string;
  amount: number;
  sessionPub: string;
  seq: number;
  sig: string;
};

const SIG_RE = /^[0-9a-f]{128}$/;
const G1_RE = /^g1[02-9ac-hj-np-z]{38}$/;
const ID_RE = /^[0-9a-f]{64}$/;

export const MAX_ACCOUNT_BALANCE = 5_000_000;
export const MAX_SESSION_SPEND = 2_000_000;
export const MIN_SEND_UGNOT = 1_000;

/** Parses and strictly validates an account Send / Transfer request body. */
export function parseAccountTx(b: unknown): AccountTxInput {
  const v = b as Partial<AccountTxInput> | null;
  if (!v || typeof v !== "object") throw new AccountRejected("body must be a JSON object");
  const { mode, to, amount, sessionPub, seq, sig } = v;
  if (mode !== "send" && mode !== "transfer") throw new AccountRejected("mode must be send or transfer");
  if (typeof to !== "string") throw new AccountRejected("recipient is required");
  if (mode === "send" && !G1_RE.test(to)) throw new AccountRejected("recipient must be a valid g1 address");
  if (mode === "transfer" && !ID_RE.test(to)) throw new AccountRejected("recipient must be a 64-char hex identity");
  if (!Number.isSafeInteger(amount) || amount! < MIN_SEND_UGNOT || amount! > MAX_SESSION_SPEND) {
    throw new AccountRejected(`amount must be ${MIN_SEND_UGNOT} to ${MAX_SESSION_SPEND} ugnot`);
  }
  if (typeof sessionPub !== "string" || !PUB_RE.test(sessionPub)) throw new AccountRejected("bad session key");
  if (!Number.isSafeInteger(seq) || seq! < 0) throw new AccountRejected("bad sequence number");
  if (typeof sig !== "string" || !SIG_RE.test(sig)) throw new AccountRejected("signature must be 64 bytes of lowercase hex");
  return { mode, to, amount: amount!, sessionPub, seq: seq!, sig };
}

/** Off-chain precheck matching totient/account so the relayer never spends gas on
 *  invalid signatures, wrong sequences, insufficient balances, or cap breaches. */
export async function precheckAccountTx(v: AccountTxInput, now = Math.floor(Date.now() / 1000)): Promise<string> {
  if (!ACCOUNT_ENABLED) throw new AccountRejected("Totient Account is not enabled on this deployment", 503);
  const action = v.mode === "send" ? sendAccountAction(v.to, v.amount) : transferAccountAction(v.to, v.amount);
  const msg = actionMessage(CHAIN_ID, REALMS.login, REALMS.account, action, v.seq);
  if (!ed25519.verify(fromHex(v.sig), msg, fromHex(v.sessionPub))) {
    throw new AccountRejected("session signature does not match this transfer");
  }
  const [s, stats, spent] = await Promise.all([readSession(v.sessionPub), readAccountStats(), accountSessionSpent(v.sessionPub)]);
  if (!s) throw new AccountRejected("no session for this key: sign in again", 401);
  if (now >= s.expires) throw new AccountRejected("session expired: sign in again", 401);
  if (s.nextSeq !== v.seq) throw new AccountRejected(`wrong sequence number: expected ${s.nextSeq}`, 409);
  if (v.mode === "transfer" && v.to === s.identity) throw new AccountRejected("cannot transfer to self");
  if (spent + v.amount > stats.maxSessionSpend) {
    throw new AccountRejected("exceeds 2 GNOT per-session spend cap", 409);
  }
  const srcBal = await accountBalanceOf(s.identity);
  if (v.amount > srcBal) throw new AccountRejected("insufficient balance", 409);
  if (v.mode === "transfer") {
    // A transfer to an identity nobody owns would lock the coins for good.
    const known = await knownIdentity(v.to);
    if (known === false) throw new AccountRejected("no Google account with this identity has ever signed in to Totient", 409);
    if (known !== true) throw new AccountRejected("could not check that the recipient exists; nothing was sent, try again", 502);
    const dstBal = await accountBalanceOf(v.to);
    if (dstBal + v.amount > stats.maxBalance) {
      throw new AccountRejected("recipient balance exceeds 5 GNOT cap", 409);
    }
  }
  return s.identity;
}
