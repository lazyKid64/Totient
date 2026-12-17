"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { ed25519 } from "@noble/curves/ed25519.js";
import RelayerStrip from "@/components/RelayerStrip";
import Button from "@/components/ui/button";
import { CHAIN_ID, REALMS, realmUrl } from "@/lib/config";
import { fromHex, toHex } from "@/lib/encoding";
import {
  cleanDomain,
  createAction,
  formError,
  inviteFragment,
  inviteMessage,
  makeInvites,
  MAX_OPTIONS,
  MIN_OPTIONS,
  organiserText,
  orgVoteAction,
  parseInvite,
  timeLeft,
  voteDuration,
  type Invite,
} from "@/lib/org";
import { signInHref } from "@/lib/returnto";
import { type Active, loadActive, SESSION_EVENT, signAction } from "@/lib/session";
import ClosesAt, { showDate } from "./ClosesAt";
import css from "./org.module.css";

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

/** The time, refreshed every 30 s. 0 before the page has loaded. */
function useNow(): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const every = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, []);
  return now;
}

function Closing({ b }: { b: Ballot }) {
  const now = useNow();
  // The chain counts from its own clock, a few seconds behind: show the minute the organiser chose.
  const at = showDate(Math.round(b.closes / 60) * 60_000);
  if (!b.open) return <>Closed {at}.</>;
  return (
    <>
      Closes {at}
      {now > 0 && ` (${timeLeft(b.closes * 1000, now)})`}.
    </>
  );
}

/** "Yes won with 3 votes." once a vote is closed. */
function outcome(b: Ballot): string {
  const top = Math.max(...b.counts);
  if (!top) return "Nobody voted.";
  const won = b.options.filter((_, i) => b.counts[i] === top);
  return won.length > 1 ? `Tied: ${won.join(", ")}.` : `${won[0]} won with ${top} ${top === 1 ? "vote" : "votes"}.`;
}

function Tally({ b }: { b: Ballot }) {
  const total = b.counts.reduce((a, c) => a + c, 0);
  const turnout = Math.round((total / b.invites) * 100);
  return (
    <>
      {!b.open && <p style={{ margin: "14px 0 0", overflowWrap: "anywhere" }}>{outcome(b)}</p>}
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
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 18, fontSize: 14 }}>
        <span className="muted" style={{ flex: "none" }}>
          Turnout {total} of {b.invites} ({turnout}%)
        </span>
        <div style={{ flex: 1, height: 4, borderRadius: 2, background: "var(--line)" }} aria-hidden="true">
          <div style={{ width: `${turnout}%`, height: "100%", borderRadius: 2, background: "var(--mark)" }} />
        </div>
      </div>
    </>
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
            From {b.org}. You hold one of {b.invites} invites. <Closing b={b} />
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
            The organiser&apos;s name and domain are not verified. Votes are public on the chain. If the organiser remembers who got this
            link, they can see how you voted. The organiser makes every link, so they could also vote with unused ones, and anyone can pass
            a link on: treat results as a poll among people the organiser trusts, not a secure election.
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

type Made = { question: string; urls: string[] };

/** The form. It mounts only once someone is signed in, so it can read the clock. */
function VoteForm({ onMade }: { onMade: (made: Made, text: string) => void }) {
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [count, setCount] = useState("10");
  const [closes, setCloses] = useState(() => Math.ceil((Date.now() + 7 * 86_400_000) / 3_600_000) * 3_600_000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shown = cleanDomain(domain);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = loadActive();
    if (!s) return setError("Your session has ended. Sign in again.");
    const n = Number(count);
    const wrong = formError({ name, domain, question, options, invites: n });
    if (wrong) return setError(wrong);
    if (voteDuration(closes) === null) return setError("Choose a closing time between 1 minute and 30 days from now.");
    setError("");
    setBusy(true);
    try {
      const { root, keys } = makeInvites(n);
      const seq = await nextSeq(s);
      // The contract counts from when it runs, so measure just before signing.
      const duration = voteDuration(closes);
      if (duration === null) throw new Error("The closing time has passed. Choose a later one.");
      const b = {
        org: organiserText(name, shown ?? ""),
        question: question.trim(),
        options: options.map((o) => o.trim()),
        root,
        invites: n,
        duration,
      };
      const sig = await signAction(s, REALMS.org, createAction(b), seq);
      const r = await post({ mode: "create", ...b, sessionPub: s.pub, seq, sig });
      onMade(
        {
          question: b.question,
          urls: keys.map((k, index) => `${window.location.origin}/org#${inviteFragment({ ballot: r.id, index, ...k })}`),
        },
        `Vote ${r.id} is open. Save the ${n} invite links now: nobody can make them again.`,
      );
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const resize = (n: number) => setOptions(Array.from({ length: n }, (_, i) => options[i] ?? ""));
  return (
    <form onSubmit={(e) => void create(e)} style={{ display: "grid", gap: 20, marginTop: 16, maxWidth: 560 }}>
      <label className={css.row}>
        Organiser
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme" maxLength={60} required />
      </label>
      <label className={css.row}>
        Company domain (optional)
        <input
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="acme.com"
          maxLength={80}
          autoCapitalize="none"
          spellCheck={false}
        />
        <span className="muted" style={{ fontSize: 14 }}>
          Voters see the name and domain. Nobody verifies them, and the domain does not limit who can vote. Only your invite links do.
        </span>
      </label>
      <label className={css.row}>
        Question
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Should we move the office?"
          maxLength={200}
          required
        />
      </label>
      <fieldset className={css.row} style={{ border: 0, margin: 0, padding: 0, gap: 10 }}>
        <legend style={{ padding: 0, marginBottom: 6 }}>Options</legend>
        <div className={css.count}>
          <button
            type="button"
            className={css.mini}
            aria-label="One option fewer"
            disabled={options.length <= MIN_OPTIONS}
            onClick={() => resize(options.length - 1)}
          >
            −
          </button>
          <output aria-live="polite">{options.length}</output>
          <button
            type="button"
            className={css.mini}
            aria-label="One option more"
            disabled={options.length >= MAX_OPTIONS}
            onClick={() => resize(options.length + 1)}
          >
            +
          </button>
          <span className="muted" style={{ fontSize: 14 }}>
            Choose {MIN_OPTIONS} to {MAX_OPTIONS} options
          </span>
        </div>
        {options.map((o, i) => (
          <div key={i} className={css.option}>
            <input
              value={o}
              onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))}
              placeholder={`Option ${i + 1}`}
              aria-label={`Option ${i + 1}`}
              maxLength={80}
              required
            />
            <button
              type="button"
              className={css.mini}
              aria-label={`Remove option ${i + 1}`}
              disabled={options.length <= MIN_OPTIONS}
              onClick={() => setOptions(options.filter((_, j) => j !== i))}
            >
              ×
            </button>
          </div>
        ))}
      </fieldset>
      <label className={css.row}>
        How many people can vote
        <input value={count} onChange={(e) => setCount(e.target.value)} inputMode="numeric" required />
      </label>
      <ClosesAt value={closes} onChange={setCloses} />
      <div className={css.preview} aria-label="Preview">
        <div className="muted" style={{ fontSize: 14 }}>
          What voters will see
        </div>
        <strong style={{ display: "block", marginTop: 8, overflowWrap: "anywhere" }}>{question.trim() || "Your question"}</strong>
        <div className="muted" style={{ fontSize: 14, overflowWrap: "anywhere" }}>
          From {organiserText(name, shown ?? "") || "your company"}. Closes {showDate(closes)}.
        </div>
        <ul>
          {options.map((o, i) => (
            <li key={i}>
              <span className={css.dot} aria-hidden="true" />
              {o.trim() || `Option ${i + 1}`}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <Button type="submit" disabled={busy}>
          {busy ? "Opening…" : "Open the vote"}
        </Button>
      </div>
      {error && (
        <p className="notice err" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
    </form>
  );
}

function NewVote({ session, onCreated }: { session: Active | null; onCreated: () => void }) {
  const [note, setNote] = useState<Note>(null);
  const [links, setLinks] = useState<Made | null>(null);
  const [copied, setCopied] = useState<number | "all" | null>(null);
  const [qr, setQr] = useState<{ i: number; src: string } | null>(null);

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

  const made = (m: Made, text: string) => {
    setLinks(m);
    setQr(null);
    setCopied(null);
    try {
      sessionStorage.setItem(LINKS, JSON.stringify(m));
    } catch {
      // too large or blocked: the links stay on the page
    }
    setNote({ ok: true, text });
    onCreated();
  };

  const showQr = async (i: number) => {
    if (!links) return;
    if (qr?.i === i) return setQr(null);
    setQr({ i, src: await QRCode.toDataURL(links.urls[i], { margin: 2, width: 360, color: { dark: "#0b0b0c", light: "#ffffff" } }) });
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

  return (
    <section className="card" aria-labelledby="new-h">
      <h2 id="new-h" className="hd" style={{ fontSize: 24, margin: 0 }}>
        Open a vote
      </h2>
      {session ? (
        <VoteForm onMade={made} />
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
              maxHeight: 420,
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
                  <button type="button" className={css.link} onClick={() => void copy(i)} aria-label={`Copy invite link ${i + 1}`}>
                    {copied === i ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    className={css.link}
                    onClick={() => void showQr(i)}
                    aria-label={`QR code for invite link ${i + 1}`}
                    aria-expanded={qr?.i === i}
                  >
                    QR
                  </button>
                  <a
                    className={css.link}
                    href={`https://wa.me/?text=${encodeURIComponent(`Your private link to vote on "${links.question}". It works once: ${u}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Send invite link ${i + 1} on WhatsApp`}
                  >
                    WhatsApp
                  </a>
                </span>
                {qr?.i === i && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qr.src}
                    width={180}
                    height={180}
                    alt={`QR code for invite link ${i + 1}`}
                    style={{ borderRadius: 10, margin: "8px 0" }}
                  />
                )}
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
                {b.org}. <Closing b={b} />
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
