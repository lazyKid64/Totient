import Link from "next/link";
import { CHAIN_ID } from "@/lib/config";

export default function AppBar() {
  return (
    <header className="bar">
      <div className="wrap">
        <Link href="/" className="brand hd" aria-label="Totient home">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#f2f2f2" strokeWidth="2" aria-hidden="true">
            <circle cx="8" cy="12" r="4" />
            <path d="M12 12h9M18 12v3M21 12v2" />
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
