import { NextResponse } from "next/server";
import { REALMS } from "@/lib/config";
import { keyStatus, readSession } from "@/lib/chain";
import { realmReason } from "@/lib/errors";
import { allow, clientIp } from "@/lib/ratelimit";
import { relayCall } from "@/lib/relayer";
import { parseEval } from "@/lib/evalparse";
import { LoginRejected, precheckLogin } from "@/lib/verify";

const LOGIN_GAS = 40_000_000; // measured 25.1M on a gno v1.8.1-rc.1 node

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(req: Request) {
  const ip = clientIp(req.headers);
  if (!allow(`login:${ip}`, 6, 60_000) || !allow("login:all", 120, 3600_000)) {
    return fail(429, "too many sign-ins, try again in a minute");
  }
  let body: { token?: unknown; sessionPub?: unknown; sessionExpiry?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail(400, "body must be JSON");
  }
  const { token, sessionPub, sessionExpiry } = body;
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

  try {
    const r = await relayCall(REALMS.login, "Login", [token, sessionPub, String(sessionExpiry)], LOGIN_GAS);
    const identity = String(parseEval(r.data)[0]?.value ?? "");
    return NextResponse.json({ ok: true, identity, hash: r.hash, height: r.height, gasUsed: r.gasUsed, sessionExpiry });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    return fail(422, realmReason(msg));
  }
}
