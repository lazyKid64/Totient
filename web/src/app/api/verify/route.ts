import { NextResponse } from "next/server";
import { guestbookEntry, hasVoted, identityOfAddress, knownIdentity, linkOf, readPolls } from "@/lib/chain";
import { CHAIN_ID, REALMS } from "@/lib/config";
import { allow, clientIp } from "@/lib/ratelimit";

// A public, read-only proof of what the chain holds for one Google identity:
// its wallet link, the polls it voted in and its guestbook entry. Accepts a
// 64-hex identity or a g1 wallet address linked to one.
export async function GET(req: Request) {
  if (!allow(`verify:${clientIp(req.headers)}`, 20, 60_000)) return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  const isId = /^[0-9a-f]{64}$/.test(q);
  const isAddr = /^g1[02-9ac-hj-np-z]{38}$/.test(q);
  if (!isId && !isAddr) return NextResponse.json({ ok: false, error: "paste a 64-character identity or a g1 address" }, { status: 400 });
  try {
    const identity = isId ? q : await identityOfAddress(q);
    if (!identity) {
      return NextResponse.json({ ok: true, query: q, identity: null, reason: "this wallet is not linked to a Google identity right now" });
    }
    if ((await knownIdentity(identity)) === false) {
      return NextResponse.json({
        ok: true,
        query: q,
        identity: null,
        reason: `no Google account with this identity has ever signed in through ${REALMS.login}`,
      });
    }
    const [link, entry, polls] = await Promise.all([linkOf(identity), guestbookEntry(identity), readPolls()]);
    const votes = (
      await Promise.all(polls.map(async (p) => ((await hasVoted(p.id, identity)) ? { id: p.id, question: p.question } : null)))
    ).filter((v): v is { id: number; question: string } => v !== null);
    const now = Math.floor(Date.now() / 1000);
    return NextResponse.json({
      ok: true,
      query: q,
      proof: {
        chain: CHAIN_ID,
        identity,
        derivation: "sha256(u16len‖'totient/v1/id' ‖ u16len‖issuer ‖ u16len‖clientID ‖ u16len‖sub)",
        loginRealm: REALMS.login,
        link: link ? { ...link, current: now < link.expires } : null,
        votes,
        guestbook: entry,
        neverStored: ["email", "name", "photo"],
        readAt: now,
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "could not read the chain" }, { status: 502 });
  }
}
