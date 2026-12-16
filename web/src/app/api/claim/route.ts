import { NextResponse } from "next/server";
import { ACCOUNT_ENABLED, REALMS } from "@/lib/config";
import { AccountRejected } from "@/lib/account";
import { claimInfo, claimsBy } from "@/lib/chain";
import { parseClaimTx, precheckClaimTx, relayArgs } from "@/lib/claim";
import { realmReason } from "@/lib/errors";
import { admitRequest, admitSpend } from "@/lib/guard";
import { relayCall, relayerInfo } from "@/lib/relayer";

const CLAIM_GAS = 25_000_000;

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

/** GET ?link=<pub>: the gift behind a link. GET ?by=<identity|g1>: a sender's open links. */
export async function GET(req: Request) {
  if (!ACCOUNT_ENABLED) return fail(503, "Totient Account is not enabled on this deployment");
  const { searchParams } = new URL(req.url);
  const link = searchParams.get("link") ?? "";
  const by = searchParams.get("by") ?? "";
  try {
    if (/^[0-9a-f]{64}$/.test(link)) return NextResponse.json({ ok: true, realm: REALMS.account, claim: await claimInfo(link) });
    if (by) {
      const links = await claimsBy(by);
      const claims = await Promise.all(links.map(async (l) => ({ link: l, ...(await claimInfo(l)) })));
      return NextResponse.json({ ok: true, realm: REALMS.account, claims });
    }
    return fail(400, "give ?link=<link key> or ?by=<identity or g1 address>");
  } catch {
    return fail(502, "could not read claim links from chain (is this the account v2 realm?)");
  }
}

export async function POST(req: Request) {
  if (!ACCOUNT_ENABLED) return fail(503, "Totient Account is not enabled on this deployment");
  const a = await admitRequest(req, "claim", 10);
  if ("res" in a) return a.res;

  let tx;
  try {
    tx = parseClaimTx(a.body);
  } catch (e) {
    return fail(400, e instanceof AccountRejected ? e.message : "bad claim request");
  }

  let identity: string;
  try {
    identity = await precheckClaimTx(tx);
  } catch (e) {
    if (e instanceof AccountRejected) return fail(e.status, e.message);
    return fail(502, "could not read the chain");
  }

  const stop = await admitSpend({
    route: "claim",
    subject: identity,
    perSubject: 10,
    subjectWindowSec: 3600,
    globalPerHour: 300,
    gas: CLAIM_GAS,
    balance: async () => (await relayerInfo()).balance,
    onceKey: `act:${tx.sessionPub}:${tx.seq}`,
  });
  if (stop) return stop;

  try {
    const { fn, args } = relayArgs(tx);
    const r = await relayCall(REALMS.account, fn, args, CLAIM_GAS);
    return NextResponse.json({ ok: true, identity, hash: r.hash, height: r.height, gasUsed: r.gasUsed });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    return fail(422, realmReason(msg));
  }
}
