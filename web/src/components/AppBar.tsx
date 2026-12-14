import Link from "next/link";
import { CHAIN_ID } from "@/lib/config";

export default function AppBar() {
  return (
    <header className="bar">
      <div className="wrap">
        <Link href="/" className="brand hd" aria-label="Totient home">
          <svg width="24" height="24" viewBox="64 64 384 384" fill="none" aria-hidden="true">
            <path d="M 106 92 H 346 V 132 H 276 V 300 H 236 V 132 H 106 Z" fill="#f2f2f2" />
            <rect x="366" y="92" width="40" height="40" fill="#6fd3a0" />
            <path
              d="M 216 202 H 195 A 69 69 0 0 0 195 340 H 317 A 69 69 0 0 0 317 202 H 296"
              stroke="#f2f2f2"
              strokeWidth="40"
              strokeLinecap="butt"
            />
            <rect x="236" y="380" width="40" height="40" fill="#f2f2f2" />
          </svg>
          Totient
        </Link>
        <nav className="nav" aria-label="Main">
          <Link href="/app">Sign in</Link>
          <Link href="/poll">Poll</Link>
          <Link href="/guestbook">Guestbook</Link>
          <Link href="/lab">Attack Lab</Link>
          <Link href="/trust">Trust</Link>
          <Link href="/gas">Gas</Link>
          <Link href="/features">Features</Link>
        </nav>
        <span className="pill">{CHAIN_ID} testnet</span>
      </div>
    </header>
  );
}
