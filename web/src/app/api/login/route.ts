import { NextResponse } from "next/server";
import { REALMS } from "@/lib/config";
import { keyStatus, readSession } from "@/lib/chain";
import { realmReason } from "@/lib/errors";
import { admitRequest, admitSpend, put, sha256hex } from "@/lib/guard";
import { relayCall, spendableBalance } from "@/lib/relayer";
import { parseEval } from "@/lib/evalparse";
import { LoginRejected, precheckLogin } from "@/lib/verify";

// A login also deletes up to 8 expired sessions and nonces. Measured: 29-38M
// with nothing to delete, 51M with 8.
const LOGIN_GAS = 80_000_000;

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(req: Request) {
  const a = await admitRequest(req, "login", 6);
  if ("res" in a) return a.res;
  const { token, sessionPub, sessionExpiry } = a.body;
  if (typeof token !== "string" || typeof sessionPub !== "string" || typeof sessionExpiry !== "number") {
    return fail(400, "token, sessionPub and sessionExpiry are required");
  }

  let checked;
  try {
    checked = await precheckLogin(token, sessionPub, sessionExpiry);
  } catch (e) {
    if (e instanceof LoginRejected) return fail(400, e.message);
    return fail(502, "could not check the token with Google");
  }

  try {
    const status = await keyStatus(checked.kid);
    if (status !== "active") return fail(409, `Google key ${checked.kid} is not usable on chain yet: ${status}`);
    if (await readSession(sessionPub)) return fail(409, "this session key is already signed in");
  } catch {
    return fail(502, "could not read the chain");
  }

  // A Google account gets 6 sign-ins a day, since each locks a storage deposit
  // for an hour. sub is hashed so the counter store never holds it.
  const stop = await admitSpend({
    route: "login",
    subject: sha256hex(checked.sub),
    perSubject: 6,
    subjectWindowSec: 86400,
    globalPerHour: 120,
    gas: LOGIN_GAS,
    balance: spendableBalance,
    onceKey: `login:${sessionPub}`,
  });
  if (stop) return stop;
  try {
    const r = await relayCall(REALMS.login, "Login", [token, sessionPub, String(sessionExpiry)], LOGIN_GAS);
    // Remember which token opened this session, so the replay demo can only
    // ever resend this exact token.
    await put(`tok:${sessionPub}`, sha256hex(token), Math.max(60, sessionExpiry - Math.floor(Date.now() / 1000))).catch(() => undefined);
    const identity = String(parseEval(r.data)[0]?.value ?? "");
    return NextResponse.json({ ok: true, identity, hash: r.hash, height: r.height, gasUsed: r.gasUsed, sessionExpiry });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    return fail(422, realmReason(msg));
  }
}
