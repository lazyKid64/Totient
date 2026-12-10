import { NextResponse } from "next/server";
import { REALMS } from "@/lib/config";
import { realmReason } from "@/lib/errors";
import { admitRequest, admitSpend } from "@/lib/guard";
import { relayCall, relayerInfo } from "@/lib/relayer";
import { parseVote, precheckVote, VoteRejected } from "@/lib/vote";

const VOTE_GAS = 20_000_000; // measured 9.0M on a gno v1.8.1-rc.1 node

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(req: Request) {
  const a = await admitRequest(req, "vote", 10);
  if ("res" in a) return a.res;
  let v;
  try {
    v = parseVote(a.body);
  } catch (e) {
    return fail(400, e instanceof VoteRejected ? e.message : "bad vote");
  }
  try {
    await precheckVote(v);
  } catch (e) {
    if (e instanceof VoteRejected) return fail(e.status, e.message);
    return fail(502, "could not read the chain");
  }
  const stop = await admitSpend({
    route: "vote",
    subject: v.sessionPub,
    perSubject: 20,
    subjectWindowSec: 3600,
    globalPerHour: 600,
    gas: VOTE_GAS,
    balance: async () => (await relayerInfo()).balance,
    onceKey: `act:${v.sessionPub}:${v.seq}`,
  });
  if (stop) return stop;
  try {
    const r = await relayCall(REALMS.poll, "Vote", [String(v.pollId), String(v.option), v.sessionPub, String(v.seq), v.sig], VOTE_GAS);
    return NextResponse.json({ ok: true, hash: r.hash, height: r.height, gasUsed: r.gasUsed });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    return fail(422, realmReason(msg));
  }
}
