import { NextResponse } from "next/server";
import { readBuilds } from "@/lib/chain";
import { REALMS, REPO_ENABLED } from "@/lib/config";
import { realmReason } from "@/lib/errors";
import { admitRequest, admitSpend, fail } from "@/lib/guard";
import { allow, clientIp } from "@/lib/ratelimit";
import { relayCall, relayerInfo } from "@/lib/relayer";
import { type CheckedRelease, precheckRelease, ReleaseRejected } from "@/lib/repoverify";

const RELEASE_GAS = 90_000_000;

export async function GET(req: Request) {
  if (!REPO_ENABLED) return fail(404, "repo identity is not enabled on this deployment");
  if (!allow(`repo:${clientIp(req.headers)}`, 120, 60_000)) return fail(429, "slow down");
  try {
    return NextResponse.json({ ok: true, builds: await readBuilds() });
  } catch {
    return fail(502, "could not read the chain");
  }
}

/** Records a release for a GitHub Actions run, which has no key and no gas. */
export async function POST(req: Request) {
  if (!REPO_ENABLED) return fail(404, "repo identity is not enabled on this deployment");
  const a = await admitRequest(req, "repo", 10);
  if ("res" in a) return a.res;
  let c: CheckedRelease;
  try {
    c = await precheckRelease(a.body);
  } catch (e) {
    if (e instanceof ReleaseRejected) return fail(400, e.message);
    return fail(502, "could not check the token with GitHub");
  }
  const stop = await admitSpend({
    route: "repo",
    subject: c.repositoryId,
    perSubject: 5,
    subjectWindowSec: 86400,
    globalPerHour: 10,
    gas: RELEASE_GAS,
    balance: async () => (await relayerInfo()).balance,
    onceKey: `repo:${c.jti}`,
  });
  if (stop) return stop;
  try {
    const r = await relayCall(REALMS.repo, "Release", [c.token, c.name, c.digest], RELEASE_GAS);
    return NextResponse.json({ ok: true, hash: r.hash, height: r.height, gasUsed: r.gasUsed });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    return fail(422, realmReason(msg));
  }
}
