"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { promptAlertFromError } from "@/lib/alert";
import { ACCOUNT_ENABLED, CHAIN_ID, REALMS, realmUrl, VERSION } from "@/lib/config";
import { googleAuthUrl, parseReturn, peek } from "@/lib/oauth";
import { rememberFromLocation, takeReturn } from "@/lib/returnto";
import BreakIt from "@/components/BreakIt";
import ChainPreview from "@/components/ChainPreview";
import LinkWallet, { finishLink } from "@/components/LinkWallet";
import LoginChecks from "@/components/LoginChecks";
import MyAccount from "@/components/MyAccount";
import RelayerStrip from "@/components/RelayerStrip";
import { BorderBeam } from "@/components/ui/border-beam";
import {
  type Active,
  keyKind,
  loadActive,
  logoutOnChain,
  newPending,
  nonceFor,
  SESSION_EVENT,
  saveActive,
  signOut,
  takePending,
} from "@/lib/session";
import NightHead from "@/components/NightHead";
import Button from "@/components/ui/button";

type Phase =
  | { kind: "loading" }
  | { kind: "idle"; notice?: string }
  | { kind: "working"; step: number; claims?: Record<string, unknown> }
  | { kind: "in"; session: Active; claims?: Record<string, unknown>; onChain?: boolean; notice?: string }
  | { kind: "error"; message: string };

const STEPS = [
  "Browser makes a one-time session key",
  "Google signs a token that names that key (nonce)",
  "Relayer checks the token and submits it to " + CHAIN_ID,
  "Realm verifies RS256 with modexp and opens the session",
];

function Steps({ at }: { at: number }) {
  return (
    <ol className="steps" aria-label="Sign-in progress">
      {STEPS.map((s, i) => (
        <li key={s} className={i < at ? "done" : i === at ? "now" : "todo"}>
          <span className="dot" aria-hidden="true">
            {i < at ? "✓" : i === at ? "›" : "·"}
          </span>
          <span>
            {s}
            {i === at && <span className="sr-only"> (in progress)</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function short(h: string, n = 10) {
  return h.length > 2 * n ? `${h.slice(0, n)}…${h.slice(-n)}` : h;
}

function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, until - now);
  return (
    <span>
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </span>
  );
}

const GOOGLE = (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2.1 5.1-4.4 6.7v5.6h7.1c4.2-3.8 6.6-9.5 6.6-16.3z" />
    <path
      fill="#34A853"
      d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.6c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.8C8.1 41.3 15.5 46 24 46z"
    />
    <path fill="#FBBC05" d="M11.8 28.2c-.4-1.3-.7-2.7-.7-4.2s.3-2.9.7-4.2V14H4.5C3 17 2 20.4 2 24s1 7 2.5 10l7.3-5.8z" />
    <path
      fill="#EA4335"
      d="M24 10.8c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 29.9 2 24 2 15.5 2 8.1 6.7 4.5 14l7.3 5.8c1.7-5.2 6.5-9 12.2-9z"
    />
  </svg>
);

export default function SignIn() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [autoLink, setAutoLink] = useState(false);

  const finish = useCallback(async (idToken: string, state: string) => {
    const pending = takePending();
    if (!pending || pending.state !== state) {
      const msg = "This sign-in did not start in this tab, so it was ignored. Please try again.";
      promptAlertFromError(msg, "Sign-in blocked");
      setPhase({ kind: "error", message: msg });
      return;
    }
    const claims = peek(idToken)?.payload;
    if (pending.link) {
      // A wallet-link sign-in: the wallet sends the token itself.
      const a = loadActive();
      try {
        const notice = await finishLink(pending.link, idToken, pending.pub, pending.exp);
        setPhase(a ? { kind: "in", session: a, onChain: true, notice } : { kind: "idle", notice });
      } catch (e) {
        const msg = (e as Error).message;
        promptAlertFromError(msg, "Wallet link failed");
        setPhase({ kind: "error", message: msg });
      }
      return;
    }
    setPhase({ kind: "working", step: 2, claims });
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: idToken, sessionPub: pending.pub, sessionExpiry: pending.exp }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    if (!body?.ok) {
      const msg = body?.error ?? "Could not reach the relayer.";
      promptAlertFromError(msg, "Sign-in reverted");
      setPhase({ kind: "error", message: msg });
      return;
    }
    const session: Active = {
      ...(pending.sk ? { sk: pending.sk } : {}),
      pub: pending.pub,
      exp: pending.exp,
      identity: body.identity,
      hash: body.hash,
      height: body.height,
      gasUsed: body.gasUsed,
      token: idToken,
    };
    saveActive(session);
    const back = takeReturn();
    setPhase({ kind: "in", session, claims, onChain: true, ...(back ? { notice: `Signed in. Taking you back to ${back}…` } : {}) });
    if (back) setTimeout(() => window.location.assign(back), 1500);
  }, []);

  // Reads browser-only state (URL fragment, sessionStorage) once after mount.
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      await Promise.resolve();
      if (cancelled) return;
      const ret = parseReturn(window.location.hash);
      if (ret) {
        history.replaceState(null, "", window.location.pathname);
        if ("error" in ret) {
          takePending();
          const msg = ret.error === "access_denied" ? "Sign-in was cancelled." : `Google returned: ${ret.error}`;
          promptAlertFromError(msg, "Sign-in cancelled");
          setPhase({ kind: "error", message: msg });
        } else {
          void finish(ret.idToken, ret.state);
        }
        return;
      }
      const wantsLink = new URLSearchParams(window.location.search).get("link") === "adena";
      if (wantsLink) {
        history.replaceState(null, "", window.location.pathname);
        setAutoLink(true);
      }
      const a = loadActive();
      if (!a) {
        setPhase({ kind: "idle" });
        return;
      }
      setPhase({ kind: "in", session: a });
      fetch(`/api/session?pub=${a.pub}`)
        .then((r) => r.json())
        .then((b) => setPhase({ kind: "in", session: a, onChain: Boolean(b?.ok && b.session?.identity === a.identity) }))
        .catch(() => undefined);
    };
    void init();
    const onSession = () => {
      const cur = loadActive();
      setPhase((prev) => {
        if (!cur && prev.kind === "in") return { kind: "idle", notice: "Signed out." };
        return prev;
      });
    };
    window.addEventListener(SESSION_EVENT, onSession);
    return () => {
      cancelled = true;
      window.removeEventListener(SESSION_EVENT, onSession);
    };
  }, [finish]);

  const start = async () => {
    setPhase({ kind: "working", step: 1 });
    const p = await newPending();
    rememberFromLocation();
    window.location.assign(googleAuthUrl(`${window.location.origin}/app`, nonceFor(p), p.state));
  };

  return (
    <>
      <NightHead>
        <div className="page-banner" style={{ marginBottom: 32 }}>
          {phase.kind !== "in" && (
            <p className="kicker">
              <i aria-hidden="true" /> Verified inside a Gno realm on {CHAIN_ID}
            </p>
          )}
          <h1 className="hd signin-title">{phase.kind === "in" ? "You're signed in on chain" : "Sign in with Google"}</h1>
          <p className="muted page-banner__desc" style={{ margin: "0 0 28px" }}>
            {phase.kind === "in"
              ? "This tab holds a session key that the realm accepts until it expires. No wallet was needed."
              : "No wallet and no seed phrase. Google signs a token, and the Gno realm checks that signature itself."}
          </p>
          {phase.kind === "idle" && (
            <Button size="lg" icon={GOOGLE} onClick={() => void start()}>
              Continue with Google
            </Button>
          )}
        </div>
      </NightHead>
      <div className="signin-grid">
        <BorderBeam className="fade grid min-w-0 rounded-2xl" speed={6} length={12}>
          <section className="card signin-main" aria-live="polite">
            {phase.kind === "loading" && <p className="muted">Loading…</p>}

            {phase.kind === "idle" && (
              <>
                <ul className="facts" aria-label="At a glance">
                  <li>
                    <b>0</b> wallets or seed phrases
                  </li>
                  <li>
                    <b>1</b> transaction to sign in
                  </li>
                  <li>
                    <b>2048</b>-bit RSA, checked on chain
                  </li>
                </ul>
                <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>
                  Totient asks Google for <span className="mono">openid</span> only, so no email, name or photo goes on chain. Google&apos;s
                  account number for you (<span className="mono">sub</span>) is public in the login transaction: your identity is a
                  pseudonym, not anonymous.
                </p>
                {phase.notice && (
                  <p className="notice" role="status" style={{ marginTop: 14 }}>
                    {phase.notice}
                  </p>
                )}
                {VERSION === "v2" && <LinkWallet session={null} autoStart={autoLink} />}
              </>
            )}

            {phase.kind === "working" && <Steps at={phase.step} />}

            {phase.kind === "in" && (
              <>
                <Steps at={4} />
                <dl className="kv" style={{ marginTop: 24 }}>
                  <dt>Identity</dt>
                  <dd title={phase.session.identity}>{short(phase.session.identity, 12)}</dd>
                  <dt>Session key</dt>
                  <dd title={phase.session.pub}>{short(phase.session.pub, 12)}</dd>
                  <dt>Key held as</dt>
                  <dd>{keyKind(phase.session)}</dd>
                  <dt>Expires in</dt>
                  <dd>
                    <Countdown until={phase.session.exp} />
                  </dd>
                  {phase.session.hash && (
                    <>
                      <dt>Login tx</dt>
                      <dd title={phase.session.hash}>
                        {short(phase.session.hash, 10)} · block {phase.session.height.toLocaleString()} ·{" "}
                        {/* A full page load, so /check gets its own policy that may reach Google. */}
                        <a href={`/check?tx=${encodeURIComponent(phase.session.hash)}`}>check it yourself</a>
                      </dd>
                      <dt>Gas used</dt>
                      <dd>{phase.session.gasUsed.toLocaleString()}</dd>
                    </>
                  )}
                  <dt>On chain</dt>
                  <dd className={phase.onChain === false ? "bad" : "ok"}>
                    {phase.onChain === undefined
                      ? "checking…"
                      : phase.onChain
                        ? "session found in " + REALMS.login.split("/").slice(-2).join("/")
                        : "not found"}
                  </dd>
                </dl>
                <div className="btns" style={{ marginTop: 24 }}>
                  <Button variant="dark" href={realmUrl(REALMS.login)} target="_blank" rel="noreferrer">
                    View the realm
                  </Button>
                  <Button href="/poll">Vote in the demo poll</Button>
                  {VERSION === "v2" && (
                    <Button
                      variant="dark"
                      onClick={() => {
                        const s = phase.session;
                        void logoutOnChain(s)
                          .then(() => {
                            signOut();
                            router.push("/");
                          })
                          .catch((e: Error) => {
                            promptAlertFromError(e, "On-chain sign out failed");
                            setPhase({ kind: "in", session: s, onChain: true, notice: e.message });
                          });
                      }}
                    >
                      Sign out on chain
                    </Button>
                  )}
                  <Button
                    variant="dark"
                    onClick={() => {
                      signOut();
                      router.push("/");
                    }}
                  >
                    Forget this session
                  </Button>
                </div>
                {phase.notice && (
                  <p className="notice" role="status" style={{ marginTop: 16 }}>
                    {phase.notice}
                  </p>
                )}
                <LinkWallet session={phase.session} autoStart={autoLink} />
                <SessionLinks />
              </>
            )}

            {phase.kind === "error" && (
              <>
                <p className="notice err" role="alert">
                  {phase.message}
                </p>
                <Button variant="dark" style={{ marginTop: 16 }} onClick={() => setPhase({ kind: "idle" })}>
                  Try again
                </Button>
              </>
            )}
          </section>
        </BorderBeam>

        {phase.kind === "in" ? <MyAccount session={phase.session} /> : <ChainPreview running={phase.kind === "working"} />}
      </div>
      {phase.kind === "in" && (
        <>
          {phase.session.token && (
            <BorderBeam className="fade grid min-w-0 rounded-2xl" speed={7} delay={-2} length={12} style={{ marginTop: 24 }}>
              <section className="card" aria-labelledby="checks-title">
                <h2 id="checks-title" className="hd" style={{ fontSize: 22, margin: "0 0 6px" }}>
                  What the chain checked
                </h2>
                <p className="muted" style={{ margin: "0 0 12px", fontSize: 14 }}>
                  Your login transaction passed every rule below inside the realm
                  {phase.session.height ? ` (block ${phase.session.height.toLocaleString()})` : ""}. Each value is recomputed here from
                  public data so you can see what was checked.
                </p>
                <LoginChecks
                  token={phase.session.token}
                  pub={phase.session.pub}
                  exp={phase.session.exp}
                  identity={phase.session.identity}
                />
                <details className="checks" style={{ marginTop: 12, display: "block" }}>
                  <summary>The token Google gave this tab, decoded</summary>
                  <Claims token={phase.session.token} />
                </details>
              </section>
            </BorderBeam>
          )}
          <BreakIt session={phase.session} />
        </>
      )}
      <RelayerStrip />
    </>
  );
}

/** Other realms and pages that accept this session, as equal buttons. */
function SessionLinks() {
  return (
    <nav aria-labelledby="links-title" style={{ marginTop: 32, borderTop: "1px solid var(--line)", paddingTop: 24 }}>
      <h2 id="links-title" className="hd" style={{ fontSize: 22, margin: "0 0 16px" }}>
        Use this session across realms
      </h2>
      <div className="btns">
        {ACCOUNT_ENABLED ? (
          <Button variant="dark" href="/account">
            Totient Account
          </Button>
        ) : (
          <Button variant="dark" href="/poll">
            Live poll
          </Button>
        )}
        <Button variant="dark" href="/guestbook">
          Guestbook
        </Button>
        <Button variant="dark" href="/lab">
          Attack Lab
        </Button>
        <Button variant="dark" href="/gas">
          Gas and limits
        </Button>
      </div>
    </nav>
  );
}

/** Header and claims of an ID token, for display. Nothing here is secret:
 *  the same token is in the public login transaction. */
function Claims({ token }: { token: string }) {
  const d = peek(token);
  if (!d) return null;
  const rows = [...Object.entries(d.header).map(([k, v]) => ["header." + k, v] as const), ...Object.entries(d.payload)];
  return (
    <dl className="kv" style={{ marginTop: 8 }}>
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: "contents" }}>
          <dt>{k}</dt>
          <dd>{typeof v === "string" ? short(v, 22) : String(v)}</dd>
        </div>
      ))}
      <dt>signature</dt>
      <dd>{short(token.split(".")[2] ?? "", 16)} (256 bytes, RS256)</dd>
    </dl>
  );
}
