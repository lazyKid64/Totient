import "server-only";
import { ed25519 } from "@noble/curves/ed25519.js";
import { CHAIN_ID, REALMS } from "./config";
import { hasVoted, readPoll, readSession } from "./chain";
import { actionMessage, fromHex, voteAction } from "./encoding";
import { PUB_RE } from "./verify";

export class VoteRejected extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export type VoteInput = { pollId: number; option: number; sessionPub: string; seq: number; sig: string };

const SIG_RE = /^[0-9a-f]{128}$/;

/** Parses and checks a vote request's shape. */
export function parseVote(b: unknown): VoteInput {
  const v = b as Partial<VoteInput> | null;
  if (!v || typeof v !== "object") throw new VoteRejected("body must be a JSON object");
  const { pollId, option, sessionPub, seq, sig } = v;
  if (!Number.isSafeInteger(pollId) || pollId! < 1 || pollId! > 1_000_000) throw new VoteRejected("bad poll id");
  if (!Number.isSafeInteger(option) || option! < 0 || option! > 7) throw new VoteRejected("bad option");
  if (typeof sessionPub !== "string" || !PUB_RE.test(sessionPub)) throw new VoteRejected("bad session key");
  if (!Number.isSafeInteger(seq) || seq! < 0) throw new VoteRejected("bad sequence number");
  if (typeof sig !== "string" || !SIG_RE.test(sig)) throw new VoteRejected("signature must be 64 bytes of lowercase hex");
  return { pollId: pollId!, option: option!, sessionPub, seq: seq!, sig };
}

/** Everything poll.Vote and Authorize check, done off chain first so the
 *  relayer does not pay for a vote that would fail. Returns the identity. */
export async function precheckVote(v: VoteInput, now = Math.floor(Date.now() / 1000)): Promise<string> {
  const msg = actionMessage(CHAIN_ID, REALMS.login, REALMS.poll, voteAction(v.pollId, v.option), v.seq);
  if (!ed25519.verify(fromHex(v.sig), msg, fromHex(v.sessionPub))) throw new VoteRejected("session signature does not match this vote");
  const [s, poll] = await Promise.all([readSession(v.sessionPub), readPoll(v.pollId)]);
  if (!s) throw new VoteRejected("no session for this key: sign in again", 401);
  if (now >= s.expires) throw new VoteRejected("session expired: sign in again", 401);
  if (s.nextSeq !== v.seq) throw new VoteRejected(`wrong sequence number: expected ${s.nextSeq}`, 409);
  if (!poll.open) throw new VoteRejected("this poll is closed", 409);
  if (v.option >= poll.options.length) throw new VoteRejected("no such option");
  if (await hasVoted(v.pollId, s.identity)) throw new VoteRejected("this Google account already voted in this poll", 409);
  return s.identity;
}
