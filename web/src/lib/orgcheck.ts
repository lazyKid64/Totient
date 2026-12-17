import "server-only";
import { ed25519 } from "@noble/curves/ed25519.js";
import { ballotCount, ballotVoted, inviteUsed, readBallot, readSession } from "./chain";
import { CHAIN_ID, REALMS } from "./config";
import { actionMessage, fromHex } from "./encoding";
import { createAction, invited, inviteMessage, MAX_INVITES, MIN_INVITES, type NewBallot, orgVoteAction } from "./org";
import { PUB_RE } from "./verify";

export class OrgRejected extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

type Signed = { sessionPub: string; seq: number; sig: string };
export type OrgInput =
  | ({ mode: "create"; ballot: NewBallot } & Signed)
  | ({ mode: "vote"; id: number; option: number; index: number; invitePub: string; proof: string; inviteSig: string } & Signed);

const SIG_RE = /^[0-9a-f]{128}$/;
const HEX32 = /^[0-9a-f]{64}$/;
const PROOF_RE = /^(?:[0-9a-f]{64}){1,10}$/;
const int = (v: unknown, min: number, max: number): v is number => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;

function text(what: string, v: unknown, max: number): string {
  // Controls, format characters (bidi, zero-width), separators other than a plain space.
  if (typeof v !== "string" || !v || v.trim() !== v || Buffer.byteLength(v) > max || /[\p{C}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u.test(v))
    throw new OrgRejected(`${what} must be 1 to ${max} bytes of plain text`);
  return v;
}

export function parseOrg(b: Record<string, unknown>): OrgInput {
  const { sessionPub, seq, sig } = b;
  if (typeof sessionPub !== "string" || !PUB_RE.test(sessionPub)) throw new OrgRejected("bad session key");
  if (!int(seq, 0, Number.MAX_SAFE_INTEGER)) throw new OrgRejected("bad sequence number");
  if (typeof sig !== "string" || !SIG_RE.test(sig)) throw new OrgRejected("signature must be 64 bytes of lowercase hex");
  const signed = { sessionPub, seq, sig };
  if (b.mode === "create") {
    const { options, root, invites, duration } = b;
    if (!Array.isArray(options) || options.length < 2 || options.length > 8) throw new OrgRejected("need 2 to 8 options");
    const opts = options.map((o) => text("each option", o, 80));
    if (opts.some((o) => o.includes("|"))) throw new OrgRejected("options cannot contain |");
    if (typeof root !== "string" || !HEX32.test(root)) throw new OrgRejected("bad invite root");
    if (!int(invites, MIN_INVITES, MAX_INVITES)) throw new OrgRejected(`need ${MIN_INVITES} to ${MAX_INVITES} invites`);
    if (!int(duration, 60, 30 * 86400)) throw new OrgRejected("a vote must last 1 minute to 30 days");
    return {
      mode: "create",
      ballot: {
        org: text("the organiser's name", b.org, 60),
        question: text("the question", b.question, 200),
        options: opts,
        root,
        invites,
        duration,
      },
      ...signed,
    };
  }
  if (b.mode === "vote") {
    const { id, option, index, invitePub, proof, inviteSig } = b;
    if (!int(id, 1, 1_000_000) || !int(option, 0, 7) || !int(index, 0, MAX_INVITES - 1))
      throw new OrgRejected("bad vote, option or invite number");
    if (typeof invitePub !== "string" || !HEX32.test(invitePub) || typeof proof !== "string" || !PROOF_RE.test(proof))
      throw new OrgRejected("bad invite");
    if (typeof inviteSig !== "string" || !SIG_RE.test(inviteSig)) throw new OrgRejected("bad invite signature");
    return { mode: "vote", id, option, index, invitePub, proof, inviteSig, ...signed };
  }
  throw new OrgRejected("mode must be create or vote");
}

const verify = (sig: string, msg: Uint8Array, pub: string) => ed25519.verify(fromHex(sig), msg, fromHex(pub));

/** Every check of the realm, done off chain first so the relayer does not pay
 *  for a call that would fail. Returns the identity and the gas to allow. */
export async function precheckOrg(v: OrgInput, now = Math.floor(Date.now() / 1000)): Promise<{ identity: string; gas: number }> {
  const action = v.mode === "create" ? createAction(v.ballot) : orgVoteAction(v.id, v.option, v.index);
  if (!verify(v.sig, actionMessage(CHAIN_ID, REALMS.login, REALMS.org, action, v.seq), v.sessionPub))
    throw new OrgRejected("session signature does not match this request");
  const s = await readSession(v.sessionPub);
  if (!s || now >= s.expires) throw new OrgRejected("your session has ended: sign in again", 401);
  if (s.nextSeq !== v.seq) throw new OrgRejected(`wrong sequence number: expected ${s.nextSeq}`, 409);
  if (v.mode === "create") return { identity: s.identity, gas: 25_000_000 };
  if (v.id > (await ballotCount())) throw new OrgRejected("no such vote", 404);
  const b = await readBallot(v.id);
  if (!b.open) throw new OrgRejected("this vote is closed", 409);
  if (v.option >= b.options.length) throw new OrgRejected("no such option");
  if (!invited(b.root, b.invites, v.index, fromHex(v.invitePub), v.proof)) throw new OrgRejected("this invite is not for this vote", 403);
  if (!verify(v.inviteSig, inviteMessage(CHAIN_ID, REALMS.org, v.id, v.index, s.identity), v.invitePub))
    throw new OrgRejected("the invite key did not sign for this account", 403);
  const [used, voted] = await Promise.all([inviteUsed(v.id, v.index), ballotVoted(v.id, s.identity)]);
  if (voted) throw new OrgRejected("this Google account already voted", 409);
  if (used) throw new OrgRejected("this invite was already used", 409);
  // The realm scans the votes so far, about 17,000 gas each.
  return { identity: s.identity, gas: 25_000_000 + 30_000 * b.counts.reduce((x, c) => x + c, 0) };
}

export function orgCall(v: OrgInput): { fn: string; args: string[] } {
  const signed = [v.sessionPub, String(v.seq), v.sig];
  if (v.mode === "create") {
    const b = v.ballot;
    return { fn: "Create", args: [b.org, b.question, b.options.join("|"), b.root, String(b.invites), String(b.duration), ...signed] };
  }
  return { fn: "Vote", args: [String(v.id), String(v.option), String(v.index), v.invitePub, v.proof, v.inviteSig, ...signed] };
}
