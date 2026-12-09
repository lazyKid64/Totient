"use client";

import { useEffect, useState } from "react";
import { CHAIN_ID } from "@/lib/config";

/** Who pays for wallet-free transactions: the relayer's address and balance.
 *  It only forwards what your session key signed; the realm checks it all. */
export default function RelayerStrip() {
  const [r, setR] = useState<{ address: string; balance: number } | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/relayer")
      .then((x) => x.json())
      .then((b) => !cancelled && setR(b?.ok ? b : null))
      .catch(() => !cancelled && setR(null));
    return () => {
      cancelled = true;
    };
  }, []);
  if (r === undefined) return null;
  return (
    <p className="notice" style={{ fontSize: 13, margin: "24px 0 0" }}>
      <strong>Who pays the gas:</strong>{" "}
      {r ? (
        <>
          the relayer <span className="mono">{r.address}</span> holds{" "}
          <span className="mono">{(r.balance / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 })} GNOT</span> on {CHAIN_ID}.
        </>
      ) : (
        <>a relayer account on {CHAIN_ID}.</>
      )}{" "}
      It only forwards what your session key signed. It cannot change it or sign for you, and the realm checks everything again.
    </p>
  );
}
