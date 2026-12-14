"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { REALMS, realmUrl } from "@/lib/config";
import type { Active } from "@/lib/session";
import { BorderBeam } from "@/components/ui/border-beam";

type Me = {
  session: { identity: string; expires: number; nextSeq: number } | null;
  wallet: string | null;
  guestbook: string | null;
  voted: string[];
};

/** Everything the chain holds about this Google identity, read live. */
export default function MyAccount({ session }: { session: Active }) {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/me?pub=${session.pub}`)
      .then((x) => x.json())
      .catch(() => null);
    if (r?.ok) {
      setMe(r);
      setErr(null);
    } else setErr(r?.error ?? "Could not read the chain.");
  }, [session.pub]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      await Promise.resolve();
      if (!cancelled) await load();
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [load]);

  return (
    <BorderBeam className="fade grid min-w-0 rounded-2xl" speed={6} delay={-3} length={12}>
      <section className="card" aria-labelledby="me-title">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
          <h2 id="me-title" className="hd" style={{ fontSize: 22, margin: "0 0 12px" }}>
            What the chain knows about you
          </h2>
          <button className="btn" style={{ padding: "6px 14px", fontSize: 13 }} onClick={() => void load()}>
            Refresh
          </button>
        </div>
        {err && <p className="notice err">{err}</p>}
        {!me && !err && <p className="muted">Reading the chain…</p>}
        {me && !me.session && <p className="notice">No live session for this key on chain. Sign in again.</p>}
        {me?.session && (
          <dl className="kv">
            <dt>Identity</dt>
            <dd>{me.session.identity}</dd>
            <dt>Session key</dt>
            <dd>{session.pub}</dd>
            <dt>Actions signed</dt>
            <dd>
              {me.session.nextSeq} (the next one must use sequence {me.session.nextSeq})
            </dd>
            <dt>Linked wallet</dt>
            <dd>{me.wallet ?? "none"}</dd>
            <dt>Voted in</dt>
            <dd>{me.voted.length ? me.voted.join("; ") : <Link href="/poll">no poll yet</Link>}</dd>
            <dt>Guestbook</dt>
            <dd>{me.guestbook ? `“${me.guestbook}”` : <Link href="/guestbook">not signed yet</Link>}</dd>
            <dt>Never on chain</dt>
            <dd className="ok">your email, name and photo</dd>
            <dt>Public on chain</dt>
            <dd>
              Google&apos;s account number for you (<span className="mono">sub</span>) in the login transaction, so this identity is a
              pseudonym, not anonymous
            </dd>
          </dl>
        )}
        <p className="muted" style={{ fontSize: 13, margin: "16px 0 0" }}>
          Read live with SessionOf, AddressOf, HasVoted and Entry. Anyone can check the same data on{" "}
          <a href={realmUrl(REALMS.login)} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>
            gnoweb
          </a>
          .
        </p>
      </section>
    </BorderBeam>
  );
}
