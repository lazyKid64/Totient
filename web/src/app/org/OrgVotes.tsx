"use client";

import { useCallback, useEffect, useState } from "react";
import { ed25519 } from "@noble/curves/ed25519.js";
import RelayerStrip from "@/components/RelayerStrip";
import Button from "@/components/ui/button";
import { CHAIN_ID, REALMS, realmUrl } from "@/lib/config";
import { fromHex, toHex } from "@/lib/encoding";
import {
  createAction,
  inviteFragment,
  inviteMessage,
  makeInvites,
  MAX_INVITES,
  MIN_INVITES,
  orgVoteAction,
  parseInvite,
  type Invite,
} from "@/lib/org";
import { signInHref } from "@/lib/returnto";
import { type Active, loadActive, SESSION_EVENT, signAction } from "@/lib/session";

type Ballot = {
  id: number;
  org: string;
  question: string;
  options: string[];
  counts: number[];
  invites: number;
  closes: number;
  open: boolean;
};
type Note = { ok: boolean; text: string } | null;

// Kept in this tab only: the invite, so it survives the Google sign-in, and
// the links the organiser just made, so a reload does not lose them.
const INVITE = "totient.invite";
const LINKS = "totient.orgLinks";

function readInvite(): Invite | null {
  const fresh = parseInvite(window.location.hash);
  try {
    if (fresh) {
      sessionStorage.setItem(INVITE, window.location.hash);
      history.replaceState(null, "", window.location.pathname);
      return fresh;
    }
    return parseInvite(sessionStorage.getItem(INVITE) ?? "");
  } catch {
    return fresh;
  }
}

async function post(body: object) {
  const r = await fetch("/api/org", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).then((x) => x.json());
  if (!r?.ok) throw new Error(r?.error ?? "The relayer did not send this.");
  return r as { id: number; height: number };
}

async function nextSeq(s: Active): Promise<number> {
  const q = await fetch(`/api/session?pub=${s.pub}`).then((r) => r.json());
  if (!q?.ok || !q.session) throw new Error("Your session is not on chain any more. Sign in again.");
  return q.session.nextSeq;
}

function Tally({ b }: { b: Ballot }) {
  const total = b.counts.reduce((a, c) => a + c, 0);
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: "16px 0 0", display: "grid", gap: 12 }}>
      {b.options.map((o, i) => {
        const pct = total ? Math.round((b.counts[i] / total) * 100) : 0;
        return (
          <li key={i}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14, marginBottom: 6 }}>
              <span style={{ overflowWrap: "anywhere" }}>{o}</span>
              <span className="muted">
                {b.counts[i]} ({pct}%)
              </span>
            </div>
            <div style={{ height: 6, borderRadius: 3, background: "var(--line)" }} aria-hidden="true">
              <div style={{ width: `${pct}%`, height: "100%", borderRadius: 3, background: "var(--ink)", transition: "width .4s" }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function MyInvite({ invite, session, onVoted }: { invite: Invite; session: Active | null; onVoted: () => void }) {
  const [state, setState] = useState<{ ballot: Ballot; used: boolean } | null>(null);
  const [choice, setChoice] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/org?id=${invite.ballot}&index=${invite.index}`)
      .then((x) => x.json())
      .catch(() => null);
    if (r?.ok) setState({ ballot: r.ballot, used: r.used });
    else setNote({ ok: false, text: r?.error ?? "Could not read this vote from the chain." });
  }, [invite]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const vote = async () => {
    const s = loadActive();
    if (!s || choice === null) return;
    setBusy(true);
    setNote(null);
    try {
      const seq = await nextSeq(s);
      const sk = fromHex(invite.sk);
      const r = await post({
        mode: "vote",
        id: invite.ballot,
        option: choice,
        index: invite.index,
        invitePub: toHex(ed25519.getPublicKey(sk)),
        proof: invite.proof,
        inviteSig: toHex(ed25519.sign(inviteMessage(CHAIN_ID, REALMS.org, invite.ballot, invite.index, s.identity), sk)),
        sessionPub: s.pub,
        seq,
        sig: await signAction(s, REALMS.org, orgVoteAction(invite.ballot, choice, invite.index), seq),
      });
      setNote({ ok: true, text: `Your vote is counted in block ${r.height.toLocaleString()}. This link can't be used again.` });
      await load();
      onVoted();
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const b = state?.ballot;
  return (
    <section className="card" aria-labelledby="invite-h">
      <h2 id="invite-h" className="hd" style={{ fontSize: 24, margin: 0, overflowWrap: "anywhere" }}>
        {b ? b.question : "Your invite"}
      </h2>
      {!b && !note && <p className="muted">Reading your invite…</p>}
      {b && (
        <>
          <p className="muted" style={{ overflowWrap: "anywhere" }}>
            From {b.org}. You hold one of {b.invites} invites.{" "}
            {b.open ? `Closes ${new Date(b.closes * 1000).toLocaleString()}.` : "Closed."}
          </p>
          {!state.used && b.open ? (
            session ? (
              <>
                <fieldset style={{ border: 0, padding: 0, margin: "16px 0", display: "grid", gap: 10 }}>
                  <legend className="muted" style={{ padding: 0, marginBottom: 10 }}>
                    Choose one
                  </legend>
                  {b.options.map((o, i) => (
                    <label key={i} style={{ display: "flex", gap: 10, alignItems: "center", overflowWrap: "anywhere" }}>
                      <input type="radio" name="choice" checked={choice === i} onChange={() => setChoice(i)} disabled={busy} />
                      {o}
                    </label>
                  ))}
                </fieldset>
                <Button disabled={busy || choice === null} onClick={() => void vote()}>
                  {busy ? "Voting…" : "Vote"}
                </Button>
              </>
            ) : (
              <Button href={signInHref("/org")}>Sign in with Google to vote</Button>
            )
          ) : (
            <>
              {state.used && !note?.ok && <p className="notice">This invite was already used.</p>}
              <Tally b={b} />
            </>
          )}
          <p className="muted" style={{ fontSize: 14, margin: "16px 0 0" }}>
            Votes are public on the chain. If the organiser remembers who got this link, they can see how you voted. The organiser makes
            every link, so they could also vote with unused ones, and anyone can pass a link on: treat results as a poll among people the
            organiser trusts, not a secure election.
          </p>
        </>
      )}
      {note && (
        <p className={`notice ${note.ok ? "" : "err"}`} role={note.ok ? "status" : "alert"} style={{ marginTop: 16 }}>
          {note.text}
        </p>
      )}
    </section>
  );
}

function NewVote({ session, onCreated }: { session: Active | null; onCreated: () => void }) {
  const [org, setOrg] = useState("");
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState("Yes\nNo");
  const [count, setCount] = useState("10");
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [links, setLinks] = useState<{ question: string; urls: string[] } | null>(null);
  const [copied, setCopied] = useState<number | "all" | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const v = sessionStorage.getItem(LINKS);
        if (v) setLinks(JSON.parse(v));
      } catch {
        // nothing saved
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = loadActive();
    if (!s) return;
    setNote(null);
    const n = Number(count);
    const opts = options
      .split("\n")
      .map((o) => o.trim())
      .filter(Boolean);
    if (!Number.isInteger(n) || n < MIN_INVITES || n > MAX_INVITES)
      return setNote({ ok: false, text: `Enter ${MIN_INVITES} to ${MAX_INVITES} voters.` });
    if (opts.length < 2 || opts.length > 8) return setNote({ ok: false, text: "Enter 2 to 8 options, one per line." });
    setBusy(true);
    try {
      const { root, keys } = makeInvites(n);
      const b = { org: org.trim(), question: question.trim(), options: opts, root, invites: n, duration: days * 86400 };
      const seq = await nextSeq(s);
      const sig = await signAction(s, REALMS.org, createAction(b), seq);
      const r = await post({ mode: "create", ...b, sessionPub: s.pub, seq, sig });
      const made = {
        question: b.question,
        urls: keys.map((k, index) => `${window.location.origin}/org#${inviteFragment({ ballot: r.id, index, ...k })}`),
      };
      setLinks(made);
      try {
        sessionStorage.setItem(LINKS, JSON.stringify(made));
      } catch {
        // too large or blocked: the links stay on the page
      }
      setNote({ ok: true, text: `Vote ${r.id} is open. Save the ${n} invite links now: nobody can make them again.` });
      onCreated();
    } catch (x) {
      setNote({ ok: false, text: (x as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const copy = async (which: number | "all") => {
    if (!links) return;
    try {
      await navigator.clipboard.writeText(which === "all" ? links.urls.join("\n") : links.urls[which]);
      setCopied(which);
    } catch {
      setNote({ ok: false, text: "Your browser blocked copying. Download the links instead." });
    }
  };
  const download = () => {
    if (!links) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([links.urls.join("\n") + "\n"], { type: "text/plain" }));
    a.download = "invite-links.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const row = { display: "grid", gap: 6 } as const;
  return (
    <section className="card" aria-labelledby="new-h">
      <h2 id="new-h" className="hd" style={{ fontSize: 24, margin: 0 }}>
        Open a vote
      </h2>
      {session ? (
        <form onSubmit={(e) => void create(e)} style={{ display: "grid", gap: 16, marginTop: 16, maxWidth: 560 }}>
          <label style={row}>
            Organiser
            <input value={org} onChange={(e) => setOrg(e.target.value)} placeholder="Acme" maxLength={60} required />
            <span className="muted" style={{ fontSize: 14 }}>
              Voters see this name. The chain does not prove it.
            </span>
          </label>
          <label style={row}>
            Question
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Should we move the office?"
              maxLength={200}
              required
            />
          </label>
          <label style={row}>
            Options, one per line
            <textarea value={options} onChange={(e) => setOptions(e.target.value)} rows={4} required />
          </label>
          <label style={row}>
            How many people can vote
            <input value={count} onChange={(e) => setCount(e.target.value)} inputMode="numeric" required />
          </label>
          <label style={row}>
            Open for
            <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={1}>1 day</option>
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
            </select>
          </label>
          <div>
            <Button type="submit" disabled={busy}>
              {busy ? "Opening…" : "Open the vote"}
            </Button>
          </div>
        </form>
      ) : (
        <div style={{ display: "grid", gap: 16, justifyItems: "start", marginTop: 12 }}>
          <p className="muted" style={{ margin: 0 }}>
            Sign in first. You need no wallet and pay no gas.
          </p>
          <Button href={signInHref("/org")}>Sign in with Google</Button>
        </div>
      )}
      {note && (
        <p className={`notice ${note.ok ? "" : "err"}`} role={note.ok ? "status" : "alert"} style={{ marginTop: 16 }}>
          {note.text}
        </p>
      )}
      {links && (
        <div style={{ marginTop: 24 }}>
          <h3 style={{ margin: 0, fontSize: 18, overflowWrap: "anywhere" }}>Invite links for “{links.question}”</h3>
          <p className="muted">Send each person a different link. Anyone who has a link can use it, so share them privately.</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Button size="sm" onClick={() => void copy("all")}>
              {copied === "all" ? "Copied" : "Copy all links"}
            </Button>
            <Button size="sm" variant="dark" onClick={download}>
              Download links
            </Button>
          </div>
          <ol
            style={{
              margin: "16px 0 0",
              paddingLeft: 28,
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr)",
              gap: 8,
              maxHeight: 280,
              overflowY: "auto",
            }}
          >
            {links.urls.map((u, i) => (
              <li key={u} style={{ minWidth: 0 }}>
                <span style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
                  <span
                    className="mono muted"
                    style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                  >
                    {u}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copy(i)}
                    aria-label={`Copy invite link ${i + 1}`}
                    style={{
                      textDecoration: "underline",
                      background: "none",
                      border: 0,
                      padding: "4px 0",
                      color: "inherit",
                      cursor: "pointer",
                    }}
                  >
                    {copied === i ? "Copied" : "Copy"}
                  </button>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

export default function OrgVotes() {
  const [session, setSession] = useState<Active | null>(null);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [ballots, setBallots] = useState<Ballot[] | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const r = await fetch("/api/org")
      .then((x) => x.json())
      .catch(() => null);
    if (r?.ok) {
      setBallots(r.ballots);
      setError("");
    } else setError(r?.error ?? "Could not load the votes.");
  }, []);

  useEffect(() => {
    const open = () => {
      setInvite(readInvite());
      setSession(loadActive());
    };
    const t = setTimeout(() => {
      open();
      void refresh();
    }, 0);
    const sync = () => setSession(loadActive());
    window.addEventListener("hashchange", open);
    window.addEventListener(SESSION_EVENT, sync);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", open);
      window.removeEventListener(SESSION_EVENT, sync);
    };
  }, [refresh]);

  return (
    <div style={{ display: "grid", gap: 24 }}>
      {invite && <MyInvite key={`${invite.ballot}.${invite.index}`} invite={invite} session={session} onVoted={() => void refresh()} />}
      <NewVote session={session} onCreated={() => void refresh()} />
      <section className="card" aria-labelledby="all-h">
        <h2 id="all-h" className="hd" style={{ fontSize: 24, margin: 0 }}>
          Votes on chain
        </h2>
        {error && <p className="notice err">{error}</p>}
        {!error && !ballots && <p className="muted">Loading votes from chain…</p>}
        {ballots?.length === 0 && <p className="muted">No votes yet.</p>}
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {ballots?.map((b) => (
            <li key={b.id} style={{ borderTop: "1px solid var(--line)", padding: "20px 0", marginTop: 20 }}>
              <strong style={{ overflowWrap: "anywhere" }}>{b.question}</strong>
              <div className="muted" style={{ fontSize: 14, overflowWrap: "anywhere" }}>
                {b.org}. {b.counts.reduce((a, c) => a + c, 0)} of {b.invites} invites used. {b.open ? "Open." : "Closed."}
              </div>
              <Tally b={b} />
            </li>
          ))}
        </ul>
        <p style={{ marginBottom: 0 }}>
          <a href={realmUrl(REALMS.org)} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>
            Open the contract on gno.land
          </a>
        </p>
      </section>
      <RelayerStrip />
    </div>
  );
}
