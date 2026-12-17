"use client";

// Optional: link a gno.land wallet (Adena) to this Google identity on chain.
//
// v2: the browser starts a fresh Google sign-in whose nonce names the wallet
// address; on return the wallet itself sends totient/v2.LinkWallet with that
// token. A stolen session key cannot link anything.
// v1: the session key signs "totient:link:<wallet>" and the wallet sends
// LinkAddress.
import { useCallback, useEffect, useRef, useState } from "react";
import { promptAlertFromError } from "@/lib/alert";
import { googleAuthUrl } from "@/lib/oauth";
import { REALMS, VERSION } from "@/lib/config";
import { type Active, newPending, nonceFor, signAction } from "@/lib/session";
import Button from "@/components/ui/button";
import { ADENA_MISSING } from "@/lib/adena";

type AdenaResponse = { status?: string; data?: { address?: string; hash?: string }; message?: string };
type Adena = {
  AddEstablish(name: string): Promise<AdenaResponse>;
  GetAccount(): Promise<AdenaResponse>;
  DoContract(tx: unknown): Promise<AdenaResponse>;
};

// The Adena extension injects window.adena a moment after the page loads, so
// right after returning from Google it may not be there yet: wait up to 3 s.
async function getAdena(): Promise<Adena> {
  for (let i = 0; i < 30; i++) {
    const adena = (window as unknown as { adena?: Adena }).adena;
    if (adena) return adena;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(ADENA_MISSING);
}

async function walletAddress(adena: Adena): Promise<string> {
  await adena.AddEstablish("Totient");
  const acct = await adena.GetAccount();
  const addr = acct?.data?.address;
  if (!addr || !/^g1[0-9a-z]{38}$/.test(addr)) throw new Error("Adena did not return an address.");
  return addr;
}

/** v2, after Google returns: the wallet sends LinkWallet with the token. */
export async function finishLink(wallet: string, token: string, pub: string, exp: number): Promise<string> {
  const adena = await getAdena();
  const addr = await walletAddress(adena);
  if (addr !== wallet) throw new Error(`Adena is on ${addr}, but this sign-in was made for ${wallet}. Switch accounts and try again.`);
  const res = await adena.DoContract({
    messages: [
      {
        type: "/vm.m_call",
        value: { caller: addr, send: "", pkg_path: REALMS.login, func: "LinkWallet", args: [token, pub, String(exp)] },
      },
    ],
    gasFee: 90000,
    gasWanted: 90000000,
  });
  if (res?.status !== "success") throw new Error(res?.message ?? "The wallet did not send the transaction.");
  return `Linked ${addr.slice(0, 10)}…${addr.slice(-6)} to this Google identity for 90 days.`;
}

export default function LinkWallet({ session, autoStart = false }: { session?: Active | null; autoStart?: boolean }) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "ok" | "err"; text?: string }>({ kind: "idle" });
  const autoStarted = useRef(false);

  const link = useCallback(async () => {
    setState({ kind: "busy", text: "Waiting for Adena…" });
    try {
      const adena = await getAdena();
      const addr = await walletAddress(adena);
      if (VERSION === "v2") {
        setState({ kind: "busy", text: "Opening Google: sign in once more to approve this wallet…" });
        const p = await newPending(addr);
        window.location.assign(googleAuthUrl(`${window.location.origin}/app`, nonceFor(p), p.state));
        return;
      }
      if (!session) throw new Error("Sign in with Google first to link a wallet.");
      const q = await fetch(`/api/session?pub=${session.pub}`).then((r) => r.json());
      if (!q?.ok || !q.session) throw new Error("Your session is not on chain any more. Sign in again.");
      const seq: number = q.session.nextSeq;
      const sig = await signAction(session, "", `totient:link:${addr}`, seq);
      const res = await adena.DoContract({
        messages: [
          {
            type: "/vm.m_call",
            value: { caller: addr, send: "", pkg_path: REALMS.login, func: "LinkAddress", args: [session.pub, String(seq), sig] },
          },
        ],
        gasFee: 50000,
        gasWanted: 30000000,
      });
      if (res?.status !== "success") throw new Error(res?.message ?? "The wallet did not send the transaction.");
      setState({ kind: "ok", text: `Linked ${addr.slice(0, 10)}…${addr.slice(-6)} to this Google identity.` });
    } catch (e) {
      const msg = (e as Error).message;
      setState({ kind: "err", text: msg });
      promptAlertFromError(msg, "Wallet link failed");
    }
  }, [session]);

  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    const t = setTimeout(() => void link(), 0);
    return () => clearTimeout(t);
  }, [autoStart, link]);

  return (
    <div style={{ marginTop: 24, borderTop: "1px solid var(--line)", paddingTop: 20 }}>
      <h2 className="hd" style={{ fontSize: 18, margin: "0 0 6px" }}>
        Link an Adena wallet {session ? "(optional)" : ""}
      </h2>
      <p className="muted" style={{ fontSize: 14, margin: "0 0 14px" }}>
        Realms can then look up which Google identity owns a gno.land address. Your wallet sends <span className="mono">LinkWallet</span>{" "}
        and pays its gas.
        {VERSION === "v2" && " You approve with Google for this wallet only, so a stolen session key can never link a wallet."}
      </p>
      <Button variant="dark" style={{ width: "100%" }} onClick={() => void link()} disabled={state.kind === "busy"}>
        {state.kind === "busy" ? "Connecting Adena…" : "Link with Adena"}
      </Button>
      {state.text && (
        <p
          className={`notice ${state.kind === "err" ? "err" : ""}`}
          role={state.kind === "err" ? "alert" : "status"}
          style={{ marginTop: 12 }}
        >
          {state.text}
          {state.kind === "err" && state.text.includes("not found") && (
            <>
              {" "}
              <a href="https://adena.app" target="_blank" rel="noreferrer" style={{ textDecoration: "underline", color: "var(--ink)" }}>
                Install Adena ↗
              </a>
            </>
          )}
        </p>
      )}
    </div>
  );
}
