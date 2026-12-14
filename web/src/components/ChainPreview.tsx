"use client";

import { useEffect, useRef, useState } from "react";
import { CHAIN_ID } from "@/lib/config";
import { BorderBeam } from "@/components/ui/border-beam";

// The signed-out "What the chain sees" panel: live figures from the chain,
// the path a sign-in takes, and the login realm's rules playing through on a
// sample token. After sign-in, the real checks replace it.

type Stats = { chain: string; block: number; votes: number; attesters: number; threshold: number; activeKeys: number };

// A sample token, for show only: its three parts are coloured, and the part
// each rule reads lights up while that rule runs.
const SAMPLE = {
  header: "eyJhbGciOiJSUzI1NiIsImtpZCI6IjhmM2ExYyIsInR5cCI6IkpXVCJ9",
  payload: "eyJpc3MiOiJodHRwczovL2FjY291bnRzLmdvb2dsZS5jb20iLCJhdWQiOiJ0b3RpZW50Li4uIiwic3ViIjoiMTA3NzYuLi4iLCJub25jZSI6IlFtOW4uLi4ifQ",
  sig: "kq3Z0Hc7vT1xP9eQwR2mLs8bN4aYf6Ud0Jg5Ki7Ot1Ve3Xz9Cw2Bn8Mh4Rp6Gs",
};

type Part = "all" | "header" | "payload" | "sig" | "state";
const RULES: { n: string; t: string; part: Part }[] = [
  { n: "1", t: "Size and shape", part: "all" },
  { n: "2", t: "Canonical base64url", part: "all" },
  { n: "3", t: "Header: RS256, no key-fetching fields", part: "header" },
  { n: "4", t: "Strict JSON", part: "payload" },
  { n: "5", t: "Google's key is active in the registry", part: "header" },
  { n: "6–9", t: "RS256 signature, with crypto/modexp", part: "sig" },
  { n: "10", t: "Issuer is Google", part: "payload" },
  { n: "11", t: "Audience is this app", part: "payload" },
  { n: "12", t: "Fresh token", part: "payload" },
  { n: "13", t: "Account number present", part: "payload" },
  { n: "14", t: "Nonce binds your session key", part: "payload" },
  { n: "15", t: "Short session", part: "payload" },
  { n: "16", t: "Token used once", part: "state" },
  { n: "17", t: "Identity = H(issuer, app, sub)", part: "state" },
];
const FLOW = ["Browser", "Google", "Relayer", "Realm"];

export default function ChainPreview({ running }: { running?: boolean }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [relayer, setRelayer] = useState<boolean | null>(null);
  const [at, setAt] = useState(-1);
  const [hop, setHop] = useState(0);

  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.hidden) return;
      fetch("/api/stats")
        .then((r) => r.json())
        .then((j) => live && j?.ok && setStats(j.stats))
        .catch(() => undefined);
    };
    load();
    fetch("/api/relayer")
      .then((r) => r.json())
      .then((j) => live && setRelayer(Boolean(j?.ok) && !j?.paused))
      .catch(() => live && setRelayer(false));
    const t = setInterval(load, 15_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);

  // Play the rules through, hold, then start again. Reduced motion shows them done.
  const stepRef = useRef({ i: -1, hold: 0 });
  const stageToRule = [0, 3, 7, RULES.length];

  const jumpToStage = (stage: number) => {
    const nextRule = stageToRule[stage] ?? 0;
    stepRef.current = { i: nextRule, hold: 0 };
    setAt(nextRule);
    setHop(stage * 3);
  };

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t = setTimeout(() => setAt(RULES.length), 0);
      return () => clearTimeout(t);
    }
    stepRef.current = { i: -1, hold: 0 };
    const t = setInterval(() => {
      if (document.hidden) return;
      const cur = stepRef.current;
      if (cur.i >= RULES.length) {
        if (++cur.hold > 9) {
          cur.hold = 0;
          cur.i = -1;
        }
      } else {
        cur.i++;
        if (cur.i === RULES.length) window.dispatchEvent(new Event("totient:pulse"));
      }
      setAt(cur.i);
      setHop((h) => (h + 1) % (FLOW.length * 3));
    }, 380);
    return () => clearInterval(t);
  }, []);

  const part: Part | null = at >= 0 && at < RULES.length ? RULES[at].part : null;
  const lit = (p: Part) => part === "all" || part === p;
  const done = at >= RULES.length;

  return (
    <BorderBeam className="fade grid min-w-0 rounded-2xl" speed={6} delay={-3} length={12}>
      <aside className="card cp" aria-labelledby="cp-title">
        <div className="cp-head">
          <h2 id="cp-title" className="hd">
            What the chain sees
          </h2>
          <span className="cp-live" aria-live="off">
            <i className={stats ? "on" : ""} aria-hidden="true" />
            {stats ? `${stats.chain} · block ${stats.block.toLocaleString("en-US")}` : `${CHAIN_ID} · connecting…`}
          </span>
        </div>

        <ol className="cp-flow" aria-label="The path a sign-in takes">
          {FLOW.map((f, i) => (
            <li key={f} className={Math.floor(hop / 3) === i ? "on" : ""}>
              <button
                type="button"
                className="cp-flow__btn"
                aria-pressed={Math.floor(hop / 3) === i}
                onClick={() => jumpToStage(i)}
              >
                {f}
              </button>
            </li>
          ))}
        </ol>

        <p className="cp-tok mono" aria-hidden="true">
          <span className={"h" + (lit("header") ? " lit" : "")}>{SAMPLE.header}</span>.
          <span className={"p" + (lit("payload") ? " lit" : "")}>{SAMPLE.payload}</span>.
          <span className={"s" + (lit("sig") ? " lit" : "")}>{SAMPLE.sig}</span>
        </p>

        <ol className="cp-rules" aria-label="Rules the login realm checks">
          {RULES.map((r, i) => (
            <li key={r.n} className={i < at ? "ok" : i === at ? "now" : ""}>
              <span className="st" aria-hidden="true">
                {i < at ? "✓" : i === at ? "" : "·"}
              </span>
              <span className="n">{r.n}</span>
              <span>{r.t}</span>
            </li>
          ))}
        </ol>

        <p className="cp-foot muted">
          {running
            ? "Checking your token on chain now…"
            : done
              ? "All passed on a sample token. Sign in to run them on yours, inside one transaction."
              : "Running the login realm's rules on a sample token…"}
        </p>

        <dl className="cp-stats">
          <div>
            <dt>Google keys active</dt>
            <dd>{stats ? stats.activeKeys : "–"}</dd>
          </div>
          <div>
            <dt>Attester quorum</dt>
            <dd>{stats ? `${stats.threshold} of ${stats.attesters}` : "–"}</dd>
          </div>
          <div>
            <dt>Votes on chain</dt>
            <dd>{stats ? stats.votes.toLocaleString("en-US") : "–"}</dd>
          </div>
          <div>
            <dt>Relayer</dt>
            <dd className={relayer === false ? "bad" : relayer ? "ok" : ""}>{relayer === null ? "–" : relayer ? "online" : "offline"}</dd>
          </div>
        </dl>
      </aside>
    </BorderBeam>
  );
}
