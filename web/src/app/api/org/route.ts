import { NextResponse } from "next/server";
import { ballotCount, inviteUsed, readBallot, readBallots } from "@/lib/chain";
import { ORG_ENABLED, REALMS } from "@/lib/config";
import { realmReason } from "@/lib/errors";
import { parseEval } from "@/lib/evalparse";
import { admitRequest, admitSpend, fail } from "@/lib/guard";
import { MAX_INVITES } from "@/lib/org";
import { orgCall, OrgRejected, parseOrg, precheckOrg } from "@/lib/orgcheck";
import { allow, clientIp } from "@/lib/ratelimit";
import { relayCall, relayerInfo } from "@/lib/relayer";

/** GET: the newest votes. GET ?id=&index=: one vote and whether an invite is used. */
export async function GET(req: Request) {
  if (!ORG_ENABLED) return fail(404, "company votes are not enabled on this deployment");
  if (!allow(`org:${clientIp(req.headers)}`, 120, 60_000)) return fail(429, "slow down");
  const q = new URL(req.url).searchParams;
  try {
    if (!q.has("id")) return NextResponse.json({ ok: true, ballots: await readBallots() });
    const id = Number(q.get("id"));
    const index = Number(q.get("index") ?? 0);
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(index) || index < 0 || index >= MAX_INVITES)
      return fail(400, "bad vote or invite number");
    if (id > (await ballotCount())) return fail(404, "no such vote");
    const [ballot, used] = await Promise.all([readBallot(id), inviteUsed(id, index)]);
    return NextResponse.json({ ok: true, ballot, used });
  } catch {
    return fail(502, "could not read the chain");
  }
}

export async function POST(req: Request) {
  if (!ORG_ENABLED) return fail(404, "company votes are not enabled on this deployment");
  const a = await admitRequest(req, "org", 10);
  if ("res" in a) return a.res;
  let v;
  let identity;
  let gas;
  try {
    v = parseOrg(a.body);
    ({ identity, gas } = await precheckOrg(v));
  } catch (e) {
    if (e instanceof OrgRejected) return fail(e.status, e.message);
    return fail(502, "could not read the chain");
  }
  const stop = await admitSpend({
    route: `org-${v.mode}`,
    subject: identity,
    perSubject: v.mode === "create" ? 5 : 30,
    subjectWindowSec: 86400,
    globalPerHour: v.mode === "create" ? 30 : 600,
    gas,
    balance: async () => (await relayerInfo()).balance,
    onceKey: `act:${v.sessionPub}:${v.seq}`,
  });
  if (stop) return stop;
  try {
    const { fn, args } = orgCall(v);
    const r = await relayCall(REALMS.org, fn, args, gas);
    const id = v.mode === "create" ? Number(parseEval(r.data)[0]?.value ?? 0) : v.id;
    return NextResponse.json({ ok: true, id, hash: r.hash, height: r.height, gasUsed: r.gasUsed });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    return fail(422, realmReason(msg));
  }
}
