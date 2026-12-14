"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { promptAlertFromError } from "@/lib/alert";
import { REALMS } from "@/lib/config";
import { voteAction } from "@/lib/encoding";
import { type Active, loadActive, SESSION_EVENT, saveLast, signAction } from "@/lib/session";
import RelayerStrip from "@/components/RelayerStrip";
import SignedBytes from "@/components/SignedBytes";
import { BorderBeam } from "@/components/ui/border-beam";

type Poll = { id: number; question: string; options: string[]; counts: number[]; closes: number; open: boolean };
type Note = { pollId: number; kind: "ok" | "err"; text: string };
type Trace = { pollId: number; action: string; seq: number; sig: string };

export default function Polls() {
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [session, setSession] = useState<Active | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [trace, setTrace] = useState<Trace | null>(null);

  const refresh = useCallback(async () => {
    const b = await fetch("/api/polls")
      .then((r) => r.json())
      .catch(() => null);
    if (b?.ok) {
      setPolls(b.polls);
      setLoadError(null);
    } else setLoadError(b?.error ?? "Could not load the polls.");
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setSession(loadActive());
      await refresh();
    };
    void init();
    const sync = () => setSession(loadActive());
    window.addEventListener(SESSION_EVENT, sync);
    const t = setInterval(() => void refresh(), 10_000);
    return () => {
      cancelled = true;
      window.removeEventListener(SESSION_EVENT, sync);
      clearInterval(t);
    };
  }, [refresh]);

  const vote = async (p: Poll, option: number) => {
    const s = loadActive();
    if (!s) {
      setSession(null);
      return;
    }
    setBusy(p.id);
    setNote(null);
    try {
      const q = await fetch(`/api/session?pub=${s.pub}`).then((r) => r.json());
      if (!q?.ok || !q.session) throw new Error("Your session is not on chain any more. Sign in again.");
      const seq: number = q.session.nextSeq;
      const action = voteAction(p.id, option);
      const sig = await signAction(s, REALMS.poll, action, seq);
      setTrace({ pollId: p.id, action, seq, sig });
      const r = await fetch("/api/vote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pollId: p.id, option, sessionPub: s.pub, seq, sig }),
      }).then((x) => x.json());
      if (!r?.ok) throw new Error(r?.error ?? "The vote failed.");
      saveLast({ realm: REALMS.poll, fn: "Vote", args: [String(p.id), String(option)], action, seq, sig });
      setNote({
        pollId: p.id,
        kind: "ok",
        text: `Vote counted in block ${r.height.toLocaleString()} for ${r.gasUsed.toLocaleString()} gas. The poll realm asked the login realm who signed it, and got your identity back. Try reusing this signature on the Sign in page.`,
      });
      await refresh();
    } catch (e) {
      const msg = (e as Error).message;
      setNote({ pollId: p.id, kind: "err", text: msg });
      promptAlertFromError(msg, "Vote reverted");
    } finally {
      setBusy(null);
    }
  };

  if (loadError) return <p className="notice err">{loadError}</p>;
  if (!polls) return <p className="muted">Loading polls from chain…</p>;
  if (polls.length === 0) return <p className="notice">No polls yet.</p>;

  return (
    <div style={{ display: "grid", gap: 24 }}>
      {!session && (
        <p className="notice">
          <Link href="/app" style={{ textDecoration: "underline" }}>
            Sign in with Google
          </Link>{" "}
          to vote. Results are public either way.
        </p>
      )}
      {polls.map((p) => {
        const total = p.counts.reduce((a, b) => a + b, 0);
        return (
          <BorderBeam key={p.id} className="fade grid min-w-0 rounded-2xl" speed={6} delay={-p.id * 1.7} length={12}>
            <section className="card" aria-labelledby={`poll-${p.id}`}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "baseline" }}>
                <h2 id={`poll-${p.id}`} className="hd" style={{ fontSize: 24, margin: 0 }}>
                  {p.question}
                </h2>
                <span className="pill">
                  {p.open ? "open" : "closed"} · {total} vote{total === 1 ? "" : "s"}
                </span>
              </div>
              <ul style={{ listStyle: "none", padding: 0, margin: "20px 0 0", display: "grid", gap: 12 }}>
                {p.options.map((o, i) => {
                  const pct = total ? Math.round((p.counts[i] / total) * 100) : 0;
                  return (
                    <li key={o} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 12, alignItems: "center" }}>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 6 }}>
                          <span>{o}</span>
                          <span className="mono muted">
                            {p.counts[i]} · {pct}%
                          </span>
                        </div>
                        <div style={{ height: 6, borderRadius: 3, background: "var(--line)" }} aria-hidden="true">
                          <div
                            style={{ width: `${pct}%`, height: "100%", borderRadius: 3, background: "var(--ink)", transition: "width .4s" }}
                          />
                        </div>
                      </div>
                      <button
                        className="btn"
                        style={{ padding: "8px 16px" }}
                        disabled={!session || !p.open || busy !== null}
                        onClick={() => void vote(p, i)}
                        aria-label={`Vote for ${o}`}
                      >
                        {busy === p.id ? "…" : "Vote"}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {trace?.pollId === p.id && (
                <div className="trace">
                  <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                    What your session key signed for this vote:
                  </p>
                  <SignedBytes callerRealm={REALMS.poll} action={trace.action} seq={trace.seq} sig={trace.sig} />
                </div>
              )}
              {note?.pollId === p.id && (
                <p
                  className={`notice ${note.kind === "err" ? "err" : ""}`}
                  role={note.kind === "err" ? "alert" : "status"}
                  style={{ marginTop: 16 }}
                >
                  {note.text}
                </p>
              )}
            </section>
          </BorderBeam>
        );
      })}
      <RelayerStrip />
    </div>
  );
}
