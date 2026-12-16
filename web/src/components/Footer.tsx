import Link from "next/link";
import { ACCOUNT_ENABLED, CHAIN_ID, REALMS, realmUrl } from "@/lib/config";

export default function Footer() {
  return (
    <footer className="wrap foot">
      <div>
        <b className="hd" style={{ fontSize: 22 }}>
          Totient
        </b>
        <p className="muted" style={{ margin: 0, maxWidth: "34ch" }}>
          Google sign-in that a Gno realm checks itself.
        </p>
      </div>
      <nav aria-label="Product">
        <b>Product</b>
        <Link href="/app">Sign in</Link>
        {ACCOUNT_ENABLED && <Link href="/account">Account and gifts</Link>}
        <Link href="/poll">Poll</Link>
        <Link href="/features">All features</Link>
      </nav>
      <nav aria-label="Build">
        <b>Build</b>
        <Link href="/build">Realm builder</Link>
        <a href="https://github.com/lazyKid64/Totient/blob/main/docs/INTEGRATE.md">Integration guide</a>
        <Link href="/gas">Gas and limits</Link>
        <a href="https://github.com/lazyKid64/Totient">GitHub</a>
      </nav>
      <nav aria-label="Verify">
        <b>Verify</b>
        <Link href="/trust">Key registry</Link>
        <Link href="/lab">Attack Lab</Link>
        {/* A full page load, so /check gets its own policy that may reach Google. */}
        {}
        <a href="/check">Check a login</a>
        <a href={realmUrl(REALMS.login)}>Login realm</a>
      </nav>
      <p className="foot__end">Running on {CHAIN_ID}. Unaudited beta. Not affiliated with Google.</p>
    </footer>
  );
}
