import { NextResponse } from "next/server";
import { addressOf, guestbookEntry, hasVoted, readPolls, readSession } from "@/lib/chain";
import { allow, clientIp } from "@/lib/ratelimit";
import { PUB_RE } from "@/lib/verify";

// Everything the chain holds about the signed-in Google identity, read live:
// the session, the linked wallet, the polls it voted in, its guestbook entry.
export async function GET(req: Request) {
  if (!allow(`me:${clientIp(req.headers)}`, 30, 60_000)) return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });
  const pub = new URL(req.url).searchParams.get("pub") ?? "";
  if (!PUB_RE.test(pub)) return NextResponse.json({ ok: false, error: "bad session key" }, { status: 400 });
  try {
    const session = await readSession(pub);
    if (!session) return NextResponse.json({ ok: true, session: null });
    const [wallet, entry, polls] = await Promise.all([addressOf(session.identity), guestbookEntry(session.identity), readPolls()]);
    const voted = (await Promise.all(polls.map(async (p) => ((await hasVoted(p.id, session.identity)) ? p.question : null)))).filter(
      (q): q is string => q !== null,
    );
    return NextResponse.json({ ok: true, session, wallet, guestbook: entry, voted });
  } catch {
    return NextResponse.json({ ok: false, error: "could not read the chain" }, { status: 502 });
  }
}
