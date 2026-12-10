import { NextResponse } from "next/server";
import { ed25519 } from "@noble/curves/ed25519.js";
import { CHAIN_ID, REALMS } from "@/lib/config";
import { readGuestbook, readSession } from "@/lib/chain";
import { actionMessage, fromHex } from "@/lib/encoding";
import { realmReason } from "@/lib/errors";
import { admitRequest, admitSpend } from "@/lib/guard";
import { relayCall, relayerInfo } from "@/lib/relayer";
import { PUB_RE } from "@/lib/verify";
import { cleanMessage, signAction } from "@/lib/guestbook";

const SIGN_GAS = 20_000_000; // measured 9.07M on a gno v1.8.1-rc.1 node
const SIG_RE = /^[0-9a-f]{128}$/;

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function GET() {
  try {
    return NextResponse.json({ ok: true, ...(await readGuestbook()) });
  } catch {
    return fail(502, "could not read the chain");
  }
}

export async function POST(req: Request) {
  const a = await admitRequest(req, "guestbook", 6);
  if ("res" in a) return a.res;
  const b = a.body;
  const message = cleanMessage(b.message);
  const { sessionPub, seq, sig } = b;
  if (!message) return fail(400, "message must be 1 to 140 bytes with no control characters");
  if (typeof sessionPub !== "string" || !PUB_RE.test(sessionPub)) return fail(400, "bad session key");
  if (!Number.isSafeInteger(seq) || (seq as number) < 0) return fail(400, "bad sequence number");
  if (typeof sig !== "string" || !SIG_RE.test(sig)) return fail(400, "signature must be 64 bytes of lowercase hex");
  const msg = actionMessage(CHAIN_ID, REALMS.login, REALMS.guestbook, signAction(message), seq as number);
  if (!ed25519.verify(fromHex(sig), msg, fromHex(sessionPub))) return fail(400, "session signature does not match this message");
  try {
    const s = await readSession(sessionPub);
    if (!s) return fail(401, "no session for this key: sign in again");
    if (Math.floor(Date.now() / 1000) >= s.expires) return fail(401, "session expired: sign in again");
    if (s.nextSeq !== seq) return fail(409, `wrong sequence number: expected ${s.nextSeq}`);
  } catch {
    return fail(502, "could not read the chain");
  }
  const stop = await admitSpend({
    route: "guestbook",
    subject: sessionPub,
    perSubject: 10,
    subjectWindowSec: 3600,
    globalPerHour: 300,
    gas: SIGN_GAS,
    balance: async () => (await relayerInfo()).balance,
    onceKey: `act:${sessionPub}:${seq}`,
  });
  if (stop) return stop;
  try {
    const r = await relayCall(REALMS.guestbook, "Sign", [message, sessionPub, String(seq), sig], SIGN_GAS);
    return NextResponse.json({ ok: true, hash: r.hash, height: r.height, gasUsed: r.gasUsed });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    return fail(422, realmReason(msg));
  }
}
