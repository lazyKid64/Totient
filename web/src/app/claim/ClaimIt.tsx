"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ed25519 } from "@noble/curves/ed25519.js";
import { ACCOUNT_ENABLED, CHAIN_ID, REALMS } from "@/lib/config";
import { claimAction, claimMessage, fromHex, toHex } from "@/lib/encoding";
import { fmtGnot } from "@/lib/gnot";
import { signInHref } from "@/lib/returnto";
import { type Active, loadActive, SESSION_EVENT, signAction } from "@/lib/session";

// The link's secret (after #) is kept in this tab only, so it survives the
// Google sign-in round trip without ever going into a URL a server sees.
const KEY = "totient.claimKey";

type Info = { status: "open" | "expired" | "used" | "none"; amount?: number; sender?: string; expires?: number };

function readKey(): string | null {
  const m = /^#(?:k=)?([0-9a-f]{64})$/.exec(window.location.hash);
  try {
    if (m) {
      sessionStorage.setItem(KEY, m[1]);
      // Take the secret out of the address bar right away.
      history.replaceState(null, "", window.location.pathname);
      return m[1];
    }
    return sessionStorage.getItem(KEY);
  } catch {
    return m?.[1] ?? null;
  }
}

export default function ClaimIt() {
  const [sk, setSk] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState<Info | null>(null);
  const [session, setSession] = useState<Active | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ height: number; amount: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const pub = sk ? toHex(ed25519.getPublicKey(fromHex(sk))) : null;

  const load = useCallback(async (p: string) => {
    const r = await fetch(`/api/claim?link=${p}`)
      .then((x) => x.json())
      .catch(() => null);
    if (r?.ok) setInfo(r.claim as Info);
    else setErr(r?.error ?? "Could not read this gift from the chain.");
  }, []);

  useEffect(() => {
    const open = () => {
      const k = readKey();
      setSk(k);
      setInfo(null);
      setDone(null);
      setErr(null);
      setSession(loadActive());
      setReady(true);
      if (k) void load(toHex(ed25519.getPublicKey(fromHex(k))));
    };
    const t = setTimeout(open, 0);
    // A second gift link opened in this tab only changes the #fragment.
    window.addEventListener("hashchange", open);
    const sync = () => setSession(loadActive());
    window.addEventListener(SESSION_EVENT, sync);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", open);
      window.removeEventListener(SESSION_EVENT, sync);
    };
  }, [load]);

  const claim = async () => {
    const s = loadActive();
    if (!s || !sk || !pub || info?.status !== "open") return;
    setBusy(true);
    setErr(null);
    try {
      const q = await fetch(`/api/session?pub=${s.pub}`).then((r) => r.json());
      if (!q?.ok || !q.session) throw new Error("Your session is not on chain any more. Sign in again.");
      const seq: number = q.session.nextSeq;
      // The link key names the account that gets the gift; the session key proves it is yours.
      const linkSig = toHex(ed25519.sign(claimMessage(CHAIN_ID, REALMS.account, pub, s.identity), fromHex(sk)));
      const sig = await signAction(s, REALMS.account, claimAction(pub), seq);
      const r = await fetch("/api/claim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "claim", link: pub, linkSig, sessionPub: s.pub, seq, sig }),
      }).then((x) => x.json());
      if (!r?.ok) throw new Error(r?.error ?? "The relayer did not submit the claim.");
      sessionStorage.removeItem(KEY);
      setDone({ height: r.height, amount: info.amount ?? 0 });
      setInfo({ status: "used" });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  let body: React.ReactNode;
  if (!ACCOUNT_ENABLED) {
    body = <p className="muted">Totient Account is not switched on for this site yet.</p>;
  } else if (!ready) {
    body = <p className="muted">Reading your link…</p>;
  } else if (!sk) {
    body = (
      <p className="muted" style={{ margin: 0 }}>
        This page needs the full gift link, including the part after <span className="mono">#</span>. Ask the sender to send it again.
      </p>
    );
  } else if (done) {
    body = (
      <>
        <p style={{ margin: 0, fontSize: 18 }}>
          <strong>{fmtGnot(done.amount)}</strong> is now in your Totient Account (block {done.height.toLocaleString()}). You paid no gas.
        </p>
        <Link className="btn primary" href="/account">
          Open my account
        </Link>
      </>
    );
  } else if (!info) {
    body = <p className="muted">{err ?? "Looking up the gift on chain…"}</p>;
  } else if (info.status === "used") {
    body = <p style={{ margin: 0 }}>This gift was already claimed or taken back by its sender.</p>;
  } else if (info.status === "none") {
    body = <p style={{ margin: 0 }}>There is no gift behind this link. Check that you copied all of it.</p>;
  } else if (info.status === "expired") {
    body = <p style={{ margin: 0 }}>This link has expired. The sender can still take the GNOT back and send you a new one.</p>;
  } else {
    body = (
      <>
        <p style={{ margin: 0, fontSize: 18 }}>
          <strong>{fmtGnot(info.amount ?? 0)}</strong> is waiting for you
          {info.expires ? `, until ${new Date(info.expires * 1000).toLocaleString()}` : ""}.
        </p>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          From <span className="mono">{(info.sender ?? "").slice(0, 14)}…</span>. Whoever claims first with this link gets it.
        </p>
        {session ? (
          <button className="btn primary" disabled={busy} onClick={() => void claim()}>
            {busy ? "Claiming…" : "Claim it into my Totient Account"}
          </button>
        ) : (
          <Link className="btn primary" href={signInHref("/claim")}>
            Sign in with Google to claim
          </Link>
        )}
      </>
    );
  }

  return (
    <section className="card" style={{ display: "grid", gap: 14, maxWidth: 740 }}>
      {body}
      {err && info && (
        <p className="notice err" role="alert" style={{ margin: 0 }}>
          {err}
        </p>
      )}
    </section>
  );
}
