import { NextResponse } from "next/server";
import { REALMS } from "@/lib/config";
import { readLab } from "@/lib/chain";
import { realmReason } from "@/lib/errors";
import { parseEval } from "@/lib/evalparse";
import { allow, clientIp } from "@/lib/ratelimit";
import { admitRequest, admitSpend } from "@/lib/guard";
import { relayCall, relayerInfo } from "@/lib/relayer";

const LAB_GAS = 40_000_000;
const LAB_ATTACKS = 16; // lab.Count() on chain

export async function GET(req: Request) {
  if (!allow(`labread:${clientIp(req.headers)}`, 60, 60_000)) return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });
  try {
    return NextResponse.json({ ok: true, lab: await readLab() });
  } catch {
    return NextResponse.json({ ok: false, error: "could not read the Attack Lab" }, { status: 502 });
  }
}

/** Runs one attack on chain through the relayer. */
export async function POST(req: Request) {
  const a = await admitRequest(req, "lab", 4);
  if ("res" in a) return a.res;
  const id = a.body.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 0 || id >= LAB_ATTACKS)
    return NextResponse.json({ ok: false, error: "bad attack id" }, { status: 400 });
  const stop = await admitSpend({
    route: "lab",
    subject: `id:${id}`,
    perSubject: 6,
    subjectWindowSec: 3600,
    globalPerHour: 60,
    gas: LAB_GAS,
    balance: async () => (await relayerInfo()).balance,
  });
  if (stop) return stop;
  try {
    const r = await relayCall(REALMS.lab, "TryAttack", [String(id)], LAB_GAS);
    const result = String(parseEval(r.data)[0]?.value ?? "");
    return NextResponse.json({ ok: true, id, result, hash: r.hash, height: r.height, gasUsed: r.gasUsed });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC"))
      return NextResponse.json({ ok: false, error: "the relayer is not configured on this server" }, { status: 503 });
    return NextResponse.json({ ok: false, error: realmReason(msg) }, { status: 422 });
  }
}
