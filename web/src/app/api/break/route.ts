import { NextResponse } from "next/server";
import { ed25519 } from "@noble/curves/ed25519.js";
import { CHAIN_ID, REALMS } from "@/lib/config";
import { readSession } from "@/lib/chain";
import { actionMessage, fromHex, voteAction } from "@/lib/encoding";
import { realmReason } from "@/lib/errors";
import { admitRequest, admitSpend, get, sha256hex } from "@/lib/guard";
import { relayAttempt, relayerInfo } from "@/lib/relayer";
import { parseVote, VoteRejected } from "@/lib/vote";
import { PUB_RE, TOKEN_RE } from "@/lib/verify";

// "Try to break it": sends a real attack built from the caller's own session
// to the chain, so they can watch the realm refuse it. Each kind is checked
// first to be the attack it claims to be, so this route can never be used to
// relay a valid action. Refused transactions still cost the relayer gas,
// hence the tight limits.

const SIG_RE = /^[0-9a-f]{128}$/;

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(req: Request) {
  const a = await admitRequest(req, "break", 4);
  if ("res" in a) return a.res;
  const b = a.body;

  let call: { realm: string; fn: string; args: string[]; gas: number };
  try {
    if (b.kind === "replay") {
      const { token, sessionPub, sessionExpiry } = b;
      if (typeof token !== "string" || !TOKEN_RE.test(token)) return fail(400, "bad token");
      if (typeof sessionPub !== "string" || !PUB_RE.test(sessionPub)) return fail(400, "bad session key");
      if (!Number.isSafeInteger(sessionExpiry)) return fail(400, "bad session expiry");
      if (!(await readSession(sessionPub))) return fail(409, "this session is not signed in, so there is nothing to replay");
      // Only the token that actually opened this session can be replayed, so
      // this route cannot be used to relay other tokens' logins.
      if ((await get(`tok:${sessionPub}`)) !== sha256hex(token))
        return fail(409, "only the token this session signed in with (in this browser) can be replayed");
      call = { realm: REALMS.login, fn: "Login", args: [token, sessionPub, String(sessionExpiry)], gas: 40_000_000 };
    } else if (b.kind === "reuse") {
      const v = parseVote(b);
      const s = await readSession(v.sessionPub);
      if (!s) return fail(409, "this session is not signed in");
      if (v.seq >= s.nextSeq) return fail(409, "that signature has not been used yet, so this would not be a replay");
      const msg = actionMessage(CHAIN_ID, REALMS.login, REALMS.poll, voteAction(v.pollId, v.option), v.seq);
      if (!ed25519.verify(fromHex(v.sig), msg, fromHex(v.sessionPub))) return fail(400, "that is not a vote signature from this session");
      call = {
        realm: REALMS.poll,
        fn: "Vote",
        args: [String(v.pollId), String(v.option), v.sessionPub, String(v.seq), v.sig],
        gas: 20_000_000,
      };
    } else if (b.kind === "cross") {
      const { message, sessionPub, seq, sig } = b;
      if (typeof message !== "string" || message.length < 1 || message.length > 140) return fail(400, "bad message");
      if (typeof sessionPub !== "string" || !PUB_RE.test(sessionPub)) return fail(400, "bad session key");
      if (!Number.isSafeInteger(seq) || (seq as number) < 0) return fail(400, "bad sequence number");
      if (typeof sig !== "string" || !SIG_RE.test(sig)) return fail(400, "bad signature");
      if (!(await readSession(sessionPub))) return fail(409, "this session is not signed in");
      // The signature must be one made for the poll realm: that is the attack.
      const msg = actionMessage(CHAIN_ID, REALMS.login, REALMS.poll, "guestbook:" + message, seq as number);
      if (!ed25519.verify(fromHex(sig), msg, fromHex(sessionPub))) return fail(400, "that is not a poll-realm signature from this session");
      call = { realm: REALMS.guestbook, fn: "Sign", args: [message, sessionPub, String(seq), sig], gas: 20_000_000 };
    } else {
      return fail(400, "kind must be replay, reuse or cross");
    }
  } catch (e) {
    if (e instanceof VoteRejected) return fail(400, e.message);
    return fail(502, "could not read the chain");
  }

  const stop = await admitSpend({
    route: "break",
    subject: String(b.sessionPub ?? ""),
    perSubject: 6,
    subjectWindowSec: 3600,
    globalPerHour: 60,
    gas: call.gas,
    balance: async () => (await relayerInfo()).balance,
  });
  if (stop) return stop;
  try {
    const r = await relayAttempt(call.realm, call.fn, call.args, call.gas);
    return NextResponse.json({
      ok: true,
      refused: !r.ok,
      reason: r.ok ? "the chain accepted it" : realmReason(r.log),
      hash: r.hash,
      height: r.height,
      gasUsed: r.gasUsed,
    });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    // Some nodes reject a failing transaction before it reaches a block.
    return NextResponse.json({ ok: true, refused: true, reason: realmReason(msg), hash: "", height: 0, gasUsed: 0 });
  }
}
