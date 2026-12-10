import { NextResponse } from "next/server";
import { ed25519 } from "@noble/curves/ed25519.js";
import { CHAIN_ID, REALMS, VERSION } from "@/lib/config";
import { readSession } from "@/lib/chain";
import { actionMessage, fromHex } from "@/lib/encoding";
import { realmReason } from "@/lib/errors";
import { admitRequest, admitSpend, fail } from "@/lib/guard";
import { relayCall, relayerInfo } from "@/lib/relayer";
import { PUB_RE } from "@/lib/verify";

// Ends a session on chain (totient/v2 Logout). The session key signs
// "totient:logout" with its next sequence number; the relayer pays.
const LOGOUT_GAS = 15_000_000;
const SIG_RE = /^[0-9a-f]{128}$/;

export async function POST(req: Request) {
  if (VERSION !== "v2") return fail(404, "on-chain logout needs the v2 login realm");
  const a = await admitRequest(req, "logout", 6);
  if ("res" in a) return a.res;
  const { sessionPub, seq, sig } = a.body;
  if (typeof sessionPub !== "string" || !PUB_RE.test(sessionPub)) return fail(400, "bad session key");
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0) return fail(400, "bad sequence number");
  if (typeof sig !== "string" || !SIG_RE.test(sig)) return fail(400, "bad signature");
  const msg = actionMessage(CHAIN_ID, REALMS.login, "", "totient:logout", seq);
  if (!ed25519.verify(fromHex(sig), msg, fromHex(sessionPub))) return fail(400, "that is not a logout signature from this session");
  try {
    const s = await readSession(sessionPub);
    if (!s) return fail(409, "this session is not signed in");
    if (s.nextSeq !== seq) return fail(409, `wrong sequence number: expected ${s.nextSeq}`);
  } catch {
    return fail(502, "could not read the chain");
  }
  const stop = await admitSpend({
    route: "logout",
    subject: sessionPub,
    perSubject: 3,
    subjectWindowSec: 3600,
    globalPerHour: 300,
    gas: LOGOUT_GAS,
    balance: async () => (await relayerInfo()).balance,
    onceKey: `act:${sessionPub}:${seq}`,
  });
  if (stop) return stop;
  try {
    const r = await relayCall(REALMS.login, "Logout", [sessionPub, String(seq), sig], LOGOUT_GAS);
    return NextResponse.json({ ok: true, hash: r.hash, height: r.height, gasUsed: r.gasUsed });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    return fail(422, realmReason(msg));
  }
}
