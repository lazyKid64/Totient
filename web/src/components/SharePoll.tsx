"use client";

import { useState } from "react";
import QRCode from "qrcode";
import Button from "@/components/ui/button";

/** A link and a QR code for one poll: "vote with Google, no wallet". */
export default function SharePoll({ id, question }: { id: number; question: string }) {
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? `/poll#poll-${id}` : `${window.location.origin}/poll#poll-${id}`;

  async function toggle() {
    const next = !open;
    setOpen(next);
    setCopied(false);
    if (next && !qr) setQr(await QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: "#0b0b0c", light: "#ffffff" } }));
  }

  return (
    <div style={{ width: "100%" }}>
      <Button variant="dark" onClick={() => void toggle()} aria-expanded={open} style={{ marginTop: 12 }}>
        {open ? "Hide share" : "Share this poll"}
      </Button>
      {open && (
        <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "center", marginTop: 16 }}>
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} width={160} height={160} alt={`QR code linking to the poll "${question}"`} style={{ borderRadius: 12 }} />
          )}
          <div style={{ display: "grid", gap: 8, minWidth: 0, flex: "1 1 240px" }}>
            <strong>Vote with Google. No wallet, no seed phrase, no gas.</strong>
            <span className="mono muted" style={{ wordBreak: "break-all" }}>
              {url}
            </span>
            <Button
              variant="dark"

              onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}
              style={{ justifySelf: "start" }}
            >
              {copied ? "Link copied" : "Copy link"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
