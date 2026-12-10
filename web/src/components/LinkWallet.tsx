"use client";

// Optional: link a gno.land wallet (Adena) to this Google identity on chain.
// The session key signs "totient:link:<wallet address>" and the wallet itself
// sends LinkAddress, so a link needs both the wallet and a fresh sign-in.
import { useState } from "react";
import { REALMS } from "@/lib/config";
import { type Active, signAction } from "@/lib/session";

type AdenaResponse = { status?: string; data?: { address?: string; hash?: string }; message?: string };
type Adena = {
  AddEstablish(name: string): Promise<AdenaResponse>;
  GetAccount(): Promise<AdenaResponse>;
  DoContract(tx: unknown): Promise<AdenaResponse>;
};

export default function LinkWallet({ session }: { session: Active }) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "ok" | "err"; text?: string }>({ kind: "idle" });

  const link = async () => {
    const adena = (window as unknown as { adena?: Adena }).adena;
    if (!adena) {
      setState({ kind: "err", text: "Adena wallet not found in this browser." });
      return;
    }
    setState({ kind: "busy", text: "Waiting for Adena…" });
    try {
      await adena.AddEstablish("Totient");
      const acct = await adena.GetAccount();
      const addr = acct?.data?.address;
      if (!addr || !/^g1[0-9a-z]{38}$/.test(addr)) throw new Error("Adena did not return an address.");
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
      setState({ kind: "err", text: (e as Error).message });
    }
  };

  return (
    <div style={{ marginTop: 24, borderTop: "1px solid var(--line)", paddingTop: 20 }}>
      <h2 className="hd" style={{ fontSize: 18, margin: "0 0 6px" }}>
        Link a wallet (optional)
      </h2>
      <p className="muted" style={{ fontSize: 14, margin: "0 0 14px" }}>
        Realms can then look up which Google identity owns a gno.land address. Your wallet sends the transaction and pays its gas.
      </p>
      <button className="btn" onClick={() => void link()} disabled={state.kind === "busy"}>
        Link with Adena
      </button>
      {state.text && (
        <p
          className={`notice ${state.kind === "err" ? "err" : ""}`}
          role={state.kind === "err" ? "alert" : "status"}
          style={{ marginTop: 12 }}
        >
          {state.text}
        </p>
      )}
    </div>
  );
}
