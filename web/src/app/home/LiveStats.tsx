"use client";

import { useEffect, useState } from "react";
import { CHAIN_ID } from "@/lib/config";

type Stats = { block: number; attesters: number; threshold: number; activeKeys: number; keyDelay: number };

/** Four figures read from the chain. */
export default function LiveStats() {
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.hidden) return;
      fetch("/api/stats")
        .then((r) => r.json())
        .then((j) => live && j?.ok && setS(j.stats))
        .catch(() => undefined);
    };
    load();
    const t = setInterval(load, 15_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  const rows: [string, string][] = [
    [`Latest block on ${CHAIN_ID}`, s ? s.block.toLocaleString("en-US") : "–"],
    ["Google keys active", s ? String(s.activeKeys) : "–"],
    ["Attesters needed per key", s ? `${s.threshold} of ${s.attesters}` : "–"],
    ["Public wait for a new key", s ? `${s.keyDelay / 3600} hours` : "–"],
  ];
  return (
    <dl className="live">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
