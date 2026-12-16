"use client";

import { useState } from "react";
import { promptAlertFromError } from "@/lib/alert";
import { REALMS } from "@/lib/config";
import { type Active, loadLast, signAction } from "@/lib/session";
import SignedBytes from "./SignedBytes";
import { BorderBeam } from "@/components/ui/border-beam";
import Button from "@/components/ui/button";

type Result = { kind: "ok" | "err"; text: string; detail?: string };
type Attack = "replay" | "reuse" | "cross";

const CROSS_MESSAGE = "signed for the poll, sent to the guestbook";

/** Real attacks built from this tab's own session, sent to the chain so the
 *  user can watch the realm refuse each one. */
export default function BreakIt({ session }: { session: Active }) {
  const [busy, setBusy] = useState<Attack | null>(null);
  const [res, setRes] = useState<Partial<Record<Attack, Result>>>({});
  const [cross, setCross] = useState<{ seq: number; sig: string } | null>(null);
  const lastVote = typeof window === "undefined" ? null : loadLast("Vote");

  const send = async (kind: Attack, body: Record<string, unknown>) => {
    setBusy(kind);
    try {
      const r = await fetch("/api/break", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, ...body }),
      }).then((x) => x.json());
      if (!r?.ok) {
        const msg = r?.error ?? "request failed";
        setRes((s) => ({ ...s, [kind]: { kind: "err", text: msg } }));
        promptAlertFromError(msg, "Attack request failed");
      } else if (r.refused)
        setRes((s) => ({
          ...s,
          [kind]: {
            kind: "ok",
            text: `Refused by the chain: ${r.reason}`,
            detail: r.height
              ? `block ${Number(r.height).toLocaleString()} · ${Number(r.gasUsed).toLocaleString()} gas spent finding out`
              : "Refused inside the transaction, so no state changed.",
          },
        }));
      else {
        const msg = "The chain accepted it. That should never happen: please report it.";
        setRes((s) => ({ ...s, [kind]: { kind: "err", text: msg } }));
        promptAlertFromError(msg, "Unexpected chain acceptance");
      }
    } catch {
      const msg = "Could not reach the relayer.";
      setRes((s) => ({ ...s, [kind]: { kind: "err", text: msg } }));
      promptAlertFromError(msg, "Relayer error");
    } finally {
      setBusy(null);
    }
  };

  const runCross = async () => {
    const q = await fetch(`/api/session?pub=${session.pub}`)
      .then((r) => r.json())
      .catch(() => null);
    if (!q?.ok || !q.session) {
      const msg = "Your session is not on chain any more. Sign in again.";
      setRes((s) => ({ ...s, cross: { kind: "err", text: msg } }));
      promptAlertFromError(msg, "Session unavailable");
      return;
    }
    const seq: number = q.session.nextSeq;
    const sig = await signAction(session, REALMS.poll, "guestbook:" + CROSS_MESSAGE, seq);
    setCross({ seq, sig });
    await send("cross", { message: CROSS_MESSAGE, sessionPub: session.pub, seq, sig });
  };

  const rows: { id: Attack; title: string; what: string; rule: string; run: () => void; disabled?: string }[] = [
    {
      id: "replay",
      title: "Replay my sign-in token",
      what: "Sends the exact Google token you just used to Login again, as someone who copied it would.",
      rule: "rule 16: each token logs in once",
      run: () => void send("replay", { token: session.token, sessionPub: session.pub, sessionExpiry: session.exp }),
      disabled: session.token ? undefined : "Sign in again in this tab to try this.",
    },
    {
      id: "reuse",
      title: "Reuse my last vote signature",
      what: "Resends your last vote, same signature and sequence number, as a relayer trying to count it twice.",
      rule: "rule 18: each signature works once",
      run: () =>
        lastVote &&
        void send("reuse", {
          pollId: Number(lastVote.args[0]),
          option: Number(lastVote.args[1]),
          sessionPub: session.pub,
          seq: lastVote.seq,
          sig: lastVote.sig,
        }),
      disabled: lastVote ? undefined : "Vote in the demo poll first, then come back.",
    },
    {
      id: "cross",
      title: "Spend a poll signature in another realm",
      what: "Your session key signs an action for the poll realm, then it is sent to the guestbook realm instead.",
      rule: "rule 18: the signature names the realm that may use it",
      run: () => void runCross(),
    },
  ];

  return (
    <BorderBeam
      id="break"
      className="fade grid min-w-0 rounded-2xl"
      speed={7}
      delay={-1.5}
      length={12}
      style={{ marginTop: 24, scrollMarginTop: 90 }}
    >
      <section className="card" aria-labelledby="break-title">
        <h2 id="break-title" className="hd" style={{ fontSize: 22, margin: "0 0 6px" }}>
          Try to break it
        </h2>
        <p className="muted" style={{ margin: "0 0 16px" }}>
          Each button sends a real attack built from your own session to {REALMS.login.split("/").slice(-2).join("/")}. Watch the chain
          refuse it, and why.
        </p>
        <div style={{ display: "grid", gap: 16 }}>
          {rows.map((r) => (
            <div key={r.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
                <div style={{ maxWidth: 560 }}>
                  <strong>{r.title}</strong>
                  <p className="muted" style={{ margin: "4px 0 0", fontSize: 14 }}>
                    {r.what} <span className="mono">({r.rule})</span>
                  </p>
                </div>
                <Button variant="dark" disabled={busy !== null || Boolean(r.disabled)} onClick={r.run}>
                  {busy === r.id ? "Sending…" : "Try it"}
                </Button>
              </div>
              {r.disabled && (
                <p className="muted" style={{ margin: "8px 0 0", fontSize: 13 }}>
                  {r.disabled}
                </p>
              )}
              {r.id === "cross" && cross && (
                <div style={{ marginTop: 12 }}>
                  <SignedBytes callerRealm={REALMS.poll} action={"guestbook:" + CROSS_MESSAGE} seq={cross.seq} sig={cross.sig} />
                </div>
              )}
              {res[r.id] && (
                <p className={`notice ${res[r.id]!.kind === "err" ? "err" : ""}`} role="status" style={{ marginTop: 12 }}>
                  <span className={res[r.id]!.kind === "ok" ? "ok" : undefined}>{res[r.id]!.text}</span>
                  {res[r.id]!.detail && (
                    <span className="mono muted" style={{ display: "block", fontSize: 12, marginTop: 4 }}>
                      {res[r.id]!.detail}
                    </span>
                  )}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>
    </BorderBeam>
  );
}
