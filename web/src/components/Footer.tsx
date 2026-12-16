import Link from "next/link";
import SessionLink from "@/components/SessionLink";
import { ACCOUNT_ENABLED, CHAIN_ID, REALMS, realmUrl } from "@/lib/config";

/** `flush` joins a page that already ends in black. */
export default function Footer({ flush = false }: { flush?: boolean }) {
  return (
    <footer className={`foot-band on-night${flush ? " is-flush" : ""}`}>
      <div className="wrap foot">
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
          <SessionLink />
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
        <div className="foot__end">
          <p>
            Running on {CHAIN_ID}. Unaudited beta. Not affiliated with Google. <Link href="/privacy">Privacy policy</Link>
          </p>
          <a className="gnobadge" href="https://gno.land" target="_blank" rel="noreferrer" aria-label="Built on gno.land">
            <span>Built on</span>
            <svg width="21" height="25" viewBox="0 0 24 28" fill="none" aria-hidden="true">
              <path d="M12.6 1.2C8.7 5.2 4.4 10.6 4.4 15.8c0 0 3.6-1.8 7.6-1.8s7.6 1.8 7.6 1.8c0-4.9-3.6-10.2-7-14.6Z" fill="#fff" />
              <path d="M5.6 18.2c2.2-1.1 4.2-1.5 6.4-1.5s4.2.4 6.4 1.5c-.6 4.9-3.1 8.4-6.4 8.4s-5.8-3.5-6.4-8.4Z" fill="#8b8b92" />
            </svg>
            <b>gno.land</b>
          </a>
        </div>
      </div>
    </footer>
  );
}
