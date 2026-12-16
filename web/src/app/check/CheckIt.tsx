"use client";

import { useEffect, useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import { CHAIN_ID, realmUrl } from "@/lib/config";
import { signInHref } from "@/lib/returnto";
import { loadActive } from "@/lib/session";
import { base64ToBytes, checkLogin, googleModulus, normalizeHash, type Verdict } from "@/lib/txcheck";
import Button from "@/components/ui/button";

// Google's key list, fetched by the browser itself (CORS allows it).
const GOOGLE_CERTS = "https://www.googleapis.com/oauth2/v3/certs";

type State =
  | { kind: "idle" }
  | { kind: "working"; step: string }
  | { kind: "error"; error: string }
  | { kind: "done"; v: Verdict; height: number; gasUsed: number; registry: string; hash: string };

const GOOGLE_TEXT: Record<Verdict["googleMatch"], string> = {
  match: "identical to the key Google publishes right now",
  mismatch: "DIFFERENT from the key Google publishes",
  unlisted: "no longer in Google's list (Google retires keys after a few weeks), so only the registry's copy was used",
  unavailable: "Google's list could not be fetched from this browser",
};

export default function CheckIt() {
  const [input, setInput] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const [mine, setMine] = useState<string | null>(null);

  async function run(raw: string) {
    const hash = normalizeHash(raw);
    if (!hash)
      return setState({ kind: "error", error: "That isn't a transaction hash. Paste 64 hex characters or the base64 hash gnokey prints." });
    try {
      setState({ kind: "working", step: "Downloading the raw transaction" });
      const tr = await fetch(`/api/tx?hash=${hash}`).then((r) => r.json());
      if (!tr.ok) throw new Error(tr.error);
      if (tr.failed) throw new Error("this transaction failed on chain, so it opened no session");
      const identity = /\("([0-9a-f]{64})" string\)/.exec(tr.data)?.[1] ?? "";
      const txBytes = base64ToBytes(tr.tx);
      // Decode once early so a non-login transaction fails before more requests.
      const { decodeLoginCall } = await import("@/lib/txcheck");
      const call = decodeLoginCall(txBytes);
      const kid = String(JSON.parse(atob(call.token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))).kid ?? "");
      setState({ kind: "working", step: "Reading the key from the registry and from Google" });
      const [mod, google] = await Promise.all([
        fetch(`/api/modulus?kid=${encodeURIComponent(kid)}`).then((r) => r.json()),
        fetch(GOOGLE_CERTS)
          .then((r) => (r.ok ? r.json() : Promise.reject()))
          .catch(() => undefined),
      ]);
      if (!mod.ok) throw new Error(mod.error);
      setState({ kind: "working", step: "Verifying the signature and the rules" });
      const v = await checkLogin({
        hashHex: hash,
        txBytes,
        chainId: tr.chain ?? CHAIN_ID,
        identity,
        chainModulusHex: mod.modulus,
        googleModulusHex: google === undefined ? undefined : googleModulus(google, kid),
        blockTime: tr.blockTime,
      });
      setState({ kind: "done", v, height: tr.height, gasUsed: tr.gasUsed, registry: mod.registry, hash });
    } catch (e) {
      setState({ kind: "error", error: (e as Error).message || "could not check this transaction" });
    }
  }

  useEffect(() => {
    const own = loadActive()?.hash;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (own) setMine(own);
    const tx = new URLSearchParams(window.location.search).get("tx");
    if (tx) {
      setInput(tx);
      void run(tx);
    }
  }, []);

  const busy = state.kind === "working";
  return (
    <>
      <BorderBeam className="grid min-w-0 rounded-2xl" speed={8} delay={-1} length={11}>
        <section className="card">
          <h2 className="hd">Your transaction</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(input);
            }}
            style={{ display: "flex", gap: 12, flexWrap: "wrap" }}
          >
            <label htmlFor="tx-hash" className="sr-only">
              Transaction hash
            </label>
            <input
              id="tx-hash"
              className="mono"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Login transaction hash (hex or base64)"
              spellCheck={false}
              autoComplete="off"
              style={{ flex: "1 1 320px", minWidth: 0 }}
            />
            <Button variant="dark" type="submit" disabled={busy || input.trim() === ""}>
              {busy ? "Checking…" : "Check it"}
            </Button>
          </form>
          <p className="muted" style={{ margin: "12px 0 0", fontSize: 14 }}>
            {mine ? (
              <Button
                variant="dark"

                disabled={busy}
                onClick={() => {
                  setInput(mine);
                  void run(mine);
                }}
              >
                Check my last sign-in
              </Button>
            ) : (
              <>
                No hash to hand?{" "}
                <a href={signInHref("/check")} style={{ textDecoration: "underline" }}>
                  Sign in
                </a>{" "}
                (no wallet needed), then come back: your own login transaction will be one click away.
              </>
            )}
          </p>
          {state.kind === "working" && <p className="muted">{state.step}…</p>}
          {state.kind === "error" && (
            <p className="notice err" role="alert">
              {state.error}
            </p>
          )}
        </section>
      </BorderBeam>
      {state.kind === "done" && <Result s={state} />}
    </>
  );
}

function Result({ s }: { s: Extract<State, { kind: "done" }> }) {
  const { v } = s;
  const allOk = v.hashMatches && v.signatureValid && v.googleMatch !== "mismatch" && v.checks.every((c) => c.ok);
  const unchecked = (v.googleMatch === "unlisted" || v.googleMatch === "unavailable" ? 1 : 0) + v.checks.filter((c) => c.unverified).length;
  const steps: [boolean, string, string, boolean?][] = [
    [
      v.hashMatches,
      "Bytes are the real transaction",
      `SHA-256 of the downloaded bytes equals the hash you pasted (block ${s.height.toLocaleString()})`,
    ],
    [
      true,
      "Decoded in this browser",
      `${v.call.func} on ${v.call.pkgPath}, sent by ${v.call.caller.slice(0, 12)}…, ${s.gasUsed.toLocaleString()} gas`,
    ],
    [
      v.googleMatch !== "mismatch",
      "Key cross-checked with Google",
      `kid ${v.kid.slice(0, 12)}…: the registry's modulus is ${GOOGLE_TEXT[v.googleMatch]}`,
      v.googleMatch === "unlisted" || v.googleMatch === "unavailable",
    ],
    [
      v.signatureValid,
      "RS256 signature re-verified",
      v.signatureValid ? "WebCrypto accepts Google's signature over the token" : "WebCrypto rejects the signature",
    ],
  ];
  return (
    <BorderBeam className="grid min-w-0 rounded-2xl" speed={7} delay={-2} length={12} style={{ marginTop: 24 }}>
      <section className="card" aria-live="polite">
        <h2 className="hd" style={{ fontSize: 22, margin: "0 0 12px" }}>
          {!allOk
            ? "✗ This login does not check out"
            : unchecked
              ? `✓ Verified in your browser, except ${unchecked} check${unchecked > 1 ? "s" : ""} marked ?`
              : "✓ Verified in your browser"}
        </h2>
        <ul className="checks" aria-label="Independent checks">
          {steps.map(([ok, title, value, unverified]) => (
            <li key={title}>
              <span
                className={!ok ? "bad" : unverified ? "warn" : "ok"}
                aria-label={!ok ? "failed" : unverified ? "not checked here" : "passed"}
              >
                {!ok ? "✗" : unverified ? "?" : "✓"}
              </span>
              <span className="rule">step</span>
              <span>
                {title}
                <span className="val">{value}</span>
              </span>
            </li>
          ))}
        </ul>
        <h3 className="hd" style={{ fontSize: 17, margin: "20px 0 8px" }}>
          The realm&apos;s rules, recomputed here
        </h3>
        <ul className="checks" aria-label="Rules recomputed in the browser">
          {v.checks.map((c) => (
            <li key={c.rule}>
              <span
                className={!c.ok ? "bad" : c.unverified ? "warn" : "ok"}
                aria-label={!c.ok ? "failed" : c.unverified ? "not checked here" : "passed"}
              >
                {!c.ok ? "✗" : c.unverified ? "?" : "✓"}
              </span>
              <span className="rule">rule {c.rule}</span>
              <span>
                {c.title}
                <span className="val">{c.value}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="muted" style={{ marginTop: 16 }}>
          Rule 16 (each token works once) is state, so it can only be enforced on chain. Read the registry yourself on{" "}
          <a href={realmUrl(s.registry)} target="_blank" rel="noreferrer">
            gnoweb
          </a>
          .
        </p>
      </section>
    </BorderBeam>
  );
}
