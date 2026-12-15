import { NextResponse } from "next/server";
import { getProvider } from "@/lib/chain";
import { REALMS } from "@/lib/config";
import { goString } from "@/lib/evalparse";
import { allow, clientIp } from "@/lib/ratelimit";

// The modulus the key registry holds for kid, read with Lookup. The browser
// compares it with the key Google publishes, so it is not taken on trust.
export async function GET(req: Request) {
  if (!allow(`mod:${clientIp(req.headers)}`, 30, 60_000)) return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });
  const kid = new URL(req.url).searchParams.get("kid") ?? "";
  if (!/^[A-Za-z0-9_\-.]{1,128}$/.test(kid)) return NextResponse.json({ ok: false, error: "bad key id" }, { status: 400 });
  try {
    const p = await getProvider();
    const out = await p.evaluateExpression(REALMS.keys, `Lookup(${goString(kid)})`);
    const m = /\(slice\[0x([0-9A-Fa-f]+)\] \[\]uint8\)/.exec(out);
    if (!m) {
      const why = /\("([^"]*)"/.exec(out.split("\n").find((l) => l.includes("error")) ?? "")?.[1];
      return NextResponse.json(
        { ok: false, error: `the registry will not serve this key${why ? `: ${why}` : ""}`, registry: REALMS.keys },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, kid, registry: REALMS.keys, modulus: m[1].toLowerCase() });
  } catch {
    return NextResponse.json({ ok: false, error: "could not read the key registry" }, { status: 502 });
  }
}
