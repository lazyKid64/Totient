import { NextResponse } from "next/server";
import { ACCOUNT_ENABLED, REALMS } from "@/lib/config";
import { AccountRejected, parseAccountTx, precheckAccountTx } from "@/lib/account";
import { accountBalanceOf, accountSessionSpent, knownIdentity, readAccountStats } from "@/lib/chain";
import { realmReason } from "@/lib/errors";
import { admitRequest, admitSpend } from "@/lib/guard";
import { relayCall, relayerInfo } from "@/lib/relayer";

const ACCOUNT_GAS = 22_000_000;

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function GET(req: Request) {
  if (!ACCOUNT_ENABLED) {
    return NextResponse.json({ ok: false, enabled: false, error: "Totient Account is not enabled on this deployment" }, { status: 503 });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id") ?? "";
  const pub = searchParams.get("pub") ?? "";
  try {
    const hasId = /^[0-9a-f]{64}$/.test(id);
    const [stats, balance, sessionSpent, known] = await Promise.all([
      readAccountStats(),
      hasId ? accountBalanceOf(id) : Promise.resolve(null),
      /^[0-9a-f]{64}$/.test(pub) ? accountSessionSpent(pub) : Promise.resolve(null),
      // Whether this Google identity has ever signed in (null: unknown or not asked).
      hasId ? knownIdentity(id) : Promise.resolve(null),
    ]);
    return NextResponse.json({ ok: true, enabled: true, realm: REALMS.account, stats, balance, sessionSpent, known });
  } catch {
    return fail(502, "could not read totient/account from chain");
  }
}

export async function POST(req: Request) {
  if (!ACCOUNT_ENABLED) return fail(503, "Totient Account is not enabled on this deployment");
  const a = await admitRequest(req, "account", 10);
  if ("res" in a) return a.res;

  let tx;
  try {
    tx = parseAccountTx(a.body);
  } catch (e) {
    return fail(400, e instanceof AccountRejected ? e.message : "bad account request");
  }

  let identity: string;
  try {
    identity = await precheckAccountTx(tx);
  } catch (e) {
    if (e instanceof AccountRejected) return fail(e.status, e.message);
    return fail(502, "could not read the chain");
  }

  const stop = await admitSpend({
    route: "account",
    subject: identity,
    perSubject: 10,
    subjectWindowSec: 3600,
    globalPerHour: 300,
    gas: ACCOUNT_GAS,
    balance: async () => (await relayerInfo()).balance,
    onceKey: `act:${tx.sessionPub}:${tx.seq}`,
  });
  if (stop) return stop;

  try {
    const fn = tx.mode === "send" ? "Send" : "Transfer";
    const r = await relayCall(REALMS.account, fn, [tx.to, String(tx.amount), tx.sessionPub, String(tx.seq), tx.sig], ACCOUNT_GAS);
    return NextResponse.json({ ok: true, hash: r.hash, height: r.height, gasUsed: r.gasUsed });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    return fail(422, realmReason(msg));
  }
}
