"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ACCOUNT_ENABLED, REALMS, realmUrl } from "@/lib/config";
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
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const r = await fetch(`/api/me?pub=${session.pub}`)
        .then((x) => x.json())
        .catch(() => null);
      if (r?.ok) {
        setMe(r);
        setErr(null);
      } else setErr(r?.error ?? "Could not read the chain.");
    } finally {
      setRefreshing(false);
    }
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
      <section className="card" aria-labelledby="me-title" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <h2 id="me-title" className="hd" style={{ fontSize: 22, margin: 0 }}>
            What the chain knows about you
          </h2>
          <button className="btn" style={{ padding: "8px 16px", fontSize: 13 }} disabled={refreshing} onClick={() => void load()}>
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {err && <p className="notice err">{err}</p>}
        {!me && !err && <p className="muted">Reading the chain…</p>}
        {me && !me.session && <p className="notice">No live session for this key on chain. Sign in again.</p>}

        {me?.session && (
          <>
            <ol className="checks journey" aria-label="Your journey, from no wallet to your own wallet">
              {(
                [
                  [
                    true,
                    "Signed in with Google",
                    "no wallet, no seed phrase, no gas from you",
                    session.hash ? `/check?tx=${encodeURIComponent(session.hash)}` : null,
                    "check it yourself",
                  ],
                  [me.voted.length > 0, "Voted in a poll", "one vote per Google account, signed by your session key", "/poll", "vote"],
                  [me.guestbook !== null, "Signed the guestbook", "a second realm trusts the same identity", "/guestbook", "sign"],
                  [me.wallet !== null, "Linked a wallet (optional)", "graduate to self-custody and keep the same identity", null, null],
                ] as [boolean, string, string, string | null, string | null][]
              ).map(([done, title, why, href, cta], i) => (
                <li key={title}>
                  <span className={done ? "ok" : "muted"} aria-label={done ? "done" : "not yet"}>
                    {done ? "✓" : "○"}
                  </span>
                  <span className="rule">step {i + 1}</span>
                  <span>
                    {title}
                    <span className="val">
                      {why}
                      {href && cta && (
                        <>
                          {" · "}
                          {/* Full page loads: /check needs its own Content-Security-Policy. */}
                          <a href={href}>{cta}</a>
                        </>
                      )}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="muted" style={{ margin: 0 }}>
              Anyone can see this record on the <a href={`/verify?q=${me.session.identity}`}>public proof page</a>.
            </p>
            <dl className="kv" style={{ margin: 0 }}>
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

            <div
              style={{
                borderTop: "1px solid var(--line)",
                paddingTop: 16,
                display: "grid",
                gap: 10,
              }}
            >
              <div
                className="muted"
                style={{ fontSize: 12, fontFamily: "var(--mono)", textTransform: "uppercase", letterSpacing: "0.08em" }}
              >
                Use this session across realms
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {ACCOUNT_ENABLED && (
                  <Link className="btn" style={{ padding: "8px 16px", fontSize: 13 }} href="/account">
                    Totient Account
                  </Link>
                )}
                <Link className="btn" style={{ padding: "8px 16px", fontSize: 13 }} href="/guestbook">
                  {me.guestbook ? "Update guestbook entry" : "Sign the guestbook"}
                </Link>
                <Link className="btn" style={{ padding: "8px 16px", fontSize: 13 }} href="/lab">
                  Try Attack Lab
                </Link>
                <Link className="btn" style={{ padding: "8px 16px", fontSize: 13 }} href="/gas">
                  Inspect gas
                </Link>
              </div>
            </div>

            <dl className="cp-stats">
              <div>
                <dt>Next nonce seq</dt>
                <dd>{me.session.nextSeq}</dd>
              </div>
              <div>
                <dt>Polls voted</dt>
                <dd className={me.voted.length ? "ok" : ""}>{me.voted.length}</dd>
              </div>
              <div>
                <dt>Guestbook</dt>
                <dd className={me.guestbook ? "ok" : ""}>{me.guestbook ? "signed" : "open"}</dd>
              </div>
              <div>
                <dt>Linked wallet</dt>
                <dd className={me.wallet ? "ok" : ""}>{me.wallet ? "linked" : "none"}</dd>
              </div>
            </dl>
          </>
        )}

        <p className="muted" style={{ fontSize: 13, margin: "auto 0 0", paddingTop: me?.session ? 4 : 0 }}>
          Read live with <span className="mono">SessionOf</span>, <span className="mono">AddressOf</span>,{" "}
          <span className="mono">HasVoted</span> and <span className="mono">Entry</span>. Anyone can check the same data on{" "}
          <a href={realmUrl(REALMS.login)} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>
            gnoweb
          </a>
          .
        </p>
      </section>
    </BorderBeam>
  );
}
