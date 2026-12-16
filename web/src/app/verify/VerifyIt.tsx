"use client";

import { useEffect, useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import { REALMS, realmUrl } from "@/lib/config";
import { loadActive } from "@/lib/session";
import Button from "@/components/ui/button";

type Proof = {
  chain: string;
  identity: string;
  derivation: string;
  loginRealm: string;
  link: { wallet: string; linked: number; expires: number; current: boolean } | null;
  votes: { id: number; question: string }[];
  guestbook: string | null;
  neverStored: string[];
  readAt: number;
};

type State =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "error"; error: string }
  | { kind: "none"; reason: string }
  | { kind: "done"; proof: Proof };

const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

export default function VerifyIt() {
  const [q, setQ] = useState("");
  const [mine, setMine] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [copied, setCopied] = useState(false);

  async function run(query: string) {
    setState({ kind: "working" });
    setCopied(false);
    try {
      const r = await fetch(`/api/verify?q=${encodeURIComponent(query.trim())}`).then((x) => x.json());
      if (!r.ok) throw new Error(r.error);
      if (!r.proof) return setState({ kind: "none", reason: r.reason });
      setState({ kind: "done", proof: r.proof });
      history.replaceState(null, "", `/verify?q=${encodeURIComponent(query.trim())}`);
    } catch (e) {
      setState({ kind: "error", error: (e as Error).message || "could not read the chain" });
    }
  }

  useEffect(() => {
    const a = loadActive();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (a?.identity) setMine(a.identity);
    const fromUrl = new URLSearchParams(window.location.search).get("q");
    if (fromUrl) {
      setQ(fromUrl);
      void run(fromUrl);
    }
  }, []);

  return (
    <>
      <BorderBeam className="grid min-w-0 rounded-2xl" speed={8} delay={-1} length={11}>
        <section className="card">
          <h2 className="hd">Who to look up</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(q);
            }}
            style={{ display: "flex", gap: 12, flexWrap: "wrap" }}
          >
            <label htmlFor="verify-q" className="sr-only">
              Identity or g1 address
            </label>
            <input
              id="verify-q"
              className="mono"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Identity (64 hex) or g1 address"
              spellCheck={false}
              autoComplete="off"
              style={{ flex: "1 1 320px", minWidth: 0 }}
            />
            <Button variant="dark" type="submit" disabled={state.kind === "working" || q.trim() === ""}>
              {state.kind === "working" ? "Reading…" : "Show proof"}
            </Button>
            {mine && (
              <Button
                variant="dark"

                onClick={() => {
                  setQ(mine);
                  void run(mine);
                }}
              >
                Use my identity
              </Button>
            )}
          </form>
          {state.kind === "error" && (
            <p className="notice err" role="alert">
              {state.error}
            </p>
          )}
          {state.kind === "none" && <p className="muted">{state.reason}.</p>}
        </section>
      </BorderBeam>
      {state.kind === "done" && (
        <BorderBeam className="grid min-w-0 rounded-2xl" speed={7} delay={-2} length={12} style={{ marginTop: 24 }}>
          <section className="card" aria-live="polite">
            <h2 className="hd" style={{ fontSize: 22, margin: "0 0 12px" }}>
              Identity {state.proof.identity.slice(0, 12)}…
            </h2>
            <dl className="kv">
              <dt>Identity</dt>
              <dd className="mono" style={{ wordBreak: "break-all" }}>
                {state.proof.identity}
              </dd>
              <dt>Derived as</dt>
              <dd className="mono">{state.proof.derivation}</dd>
              <dt>Wallet link</dt>
              <dd>
                {state.proof.link ? (
                  <>
                    <span className="mono">{state.proof.link.wallet}</span> · linked {day(state.proof.link.linked)} ·{" "}
                    {state.proof.link.current ? `valid until ${day(state.proof.link.expires)}` : `expired ${day(state.proof.link.expires)}`}
                  </>
                ) : (
                  "no wallet linked (the account works without one)"
                )}
              </dd>
              <dt>Votes</dt>
              <dd>
                {state.proof.votes.length === 0
                  ? "none"
                  : state.proof.votes.map((v) => (
                      <span key={v.id} style={{ display: "block" }}>
                        poll {v.id}: {v.question}
                      </span>
                    ))}
              </dd>
              <dt>Guestbook</dt>
              <dd>{state.proof.guestbook ? `“${state.proof.guestbook}”` : "no entry"}</dd>
              <dt>Never stored</dt>
              <dd>{state.proof.neverStored.join(", ")}</dd>
              <dt>Read live from</dt>
              <dd>
                <a href={realmUrl(REALMS.login)} target="_blank" rel="noreferrer">
                  login realm
                </a>
                {" · "}
                <a href={realmUrl(REALMS.poll)} target="_blank" rel="noreferrer">
                  poll
                </a>
                {" · "}
                <a href={realmUrl(REALMS.guestbook)} target="_blank" rel="noreferrer">
                  guestbook
                </a>{" "}
                on {state.proof.chain}
              </dd>
            </dl>
            <Button
              variant="dark"

              style={{ marginTop: 16 }}
              onClick={() => {
                void navigator.clipboard.writeText(JSON.stringify(state.proof, null, 2)).then(() => setCopied(true));
              }}
            >
              {copied ? "Copied" : "Copy proof as JSON"}
            </Button>
          </section>
        </BorderBeam>
      )}
    </>
  );
}
