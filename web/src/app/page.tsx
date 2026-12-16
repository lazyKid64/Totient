import Link from "next/link";
import AppBar from "@/components/AppBar";
import Footer from "@/components/Footer";
import Ribbon from "@/components/Ribbon";
import { ACCOUNT_ENABLED } from "@/lib/config";
import DevPicker from "./home/DevPicker";
import CheckRing from "./home/CheckRing";
import FeatureRun from "./home/FeatureRun";
import LiveStats from "./home/LiveStats";
import Button from "@/components/ui/button";

function Go({ children }: { children: string }) {
  return (
    <span className="prod__go">
      {children}
      <svg width="16" height="22" viewBox="0 0 16 22" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M2 11h11M9 7l4 4-4 4" />
      </svg>
    </span>
  );
}

const ATTACKS = [
  ["Forged padding", "rs256: signature does not match"],
  ["Unsigned token", "jwt: header alg must be RS256"],
  ["Token for another app", "jwt: audience is not this app"],
  ["Same token twice", "totient: token already used"],
];

export default function Home() {
  const account = ACCOUNT_ENABLED ? "/account" : "/features";
  return (
    <div className="stage">
      <AppBar overlay />
      <main>
        <section className="hero on-night">
          <div className="night-bg" aria-hidden="true">
            <Ribbon />
          </div>
          <div className="wrap">
            <h1>
              Login,
              <br />
              proven on chain
            </h1>
            <p>
              Sign in with Google. A Gno realm checks the signature itself, so any realm can trust who you are. No wallet, no seed phrase.
            </p>
            <div className="row">
              <Button size="lg" href="/app">
                Sign in with Google
              </Button>
              <Button size="lg" variant="dark" href="/build">
                Build a realm
              </Button>
            </div>
          </div>
          <div className="wrap">
            <LiveStats />
          </div>
          <FeatureRun />
        </section>

        <div className="wrap">
          <section className="sec" aria-labelledby="h-checks">
            <div className="sec__ring">
              <div>
                <h2 id="h-checks">Five checks, one transaction.</h2>
                <p>Every login runs through all five inside the realm. If any one fails, nothing is written.</p>
                <p>Drag the ring to turn it, or pick a check.</p>
              </div>
              <CheckRing />
            </div>
          </section>

          <section className="sec" aria-labelledby="h-use">
            <div className="sec__head">
              <h2 id="h-use">Your Google account, now useful on Gno.</h2>
              <p>Sign in, hold GNOT and send it to people who have never owned a wallet.</p>
            </div>
            <div className="trio">
              <Link className="prod" href="/app">
                <div className="prod__ui" aria-hidden="true">
                  <div className="prod__row">
                    <span>Checked by the realm</span>
                    <span className="yes">passed</span>
                  </div>
                  <hr />
                  {["Google's key is active", "RS256 signature", "Issuer and audience", "Bound to this session", "Token used once"].map(
                    (t) => (
                      <div key={t} className="prod__row">
                        <span>{t}</span>
                        <span className="yes">✓</span>
                      </div>
                    ),
                  )}
                  <span className="fake end">Continue with Google</span>
                </div>
                <h3>Sign in without a wallet</h3>
                <p>One tap, one transaction. Your session key stays in your browser.</p>
                <Go>Sign in</Go>
              </Link>
              <Link className="prod" href={account}>
                <div className="prod__ui" aria-hidden="true">
                  <div className="prod__row">
                    <span>Your balance</span>
                    <span>Example</span>
                  </div>
                  <span className="prod__big">
                    0.25 <small>GNOT</small>
                  </span>
                  <hr />
                  <span>Send to</span>
                  <span className="field">g1 address or Google ID</span>
                  <span className="field">0.1 GNOT</span>
                  <span className="fake end">Send without wallet</span>
                </div>
                <h3>Hold and send GNOT</h3>
                <p>A Totient Account belongs to your Google identity. Up to 5 GNOT while in beta.</p>
                <Go>Open your account</Go>
              </Link>
              <Link className="prod" href={ACCOUNT_ENABLED ? "/account#gift-h" : "/features"}>
                <div className="prod__ui" aria-hidden="true">
                  <div className="prod__row">
                    <span>Gift link</span>
                    <span>Example</span>
                  </div>
                  <span className="prod__big">
                    0.1 <small>GNOT</small>
                  </span>
                  <span className="field">totient/claim#k=c476…9e4e</span>
                  <hr />
                  <div className="prod__row">
                    <span>Opened by your friend</span>
                    <span className="yes">✓</span>
                  </div>
                  <div className="prod__row">
                    <span>Signed in with Google</span>
                    <span className="yes">✓</span>
                  </div>
                  <span className="fake end">Claim 0.1 GNOT</span>
                </div>
                <h3>Gift GNOT with a link</h3>
                <p>They sign in with Google to claim it. Nobody does? Take it back.</p>
                <Go>Make a gift link</Go>
              </Link>
            </div>
          </section>

          <section className="sec" aria-labelledby="h-dev">
            <div className="sec__head">
              <h2 id="h-dev">Your realm, with Google sign-in built in.</h2>
              <p>One import gives you a verified identity. You never touch a token.</p>
            </div>
            <DevPicker />
          </section>

          <section className="sec" aria-labelledby="h-lab">
            <div className="slab">
              <div>
                <h2 id="h-lab">Go ahead, try to break it.</h2>
                <p>The Attack Lab sends 15 forged tokens to the live realm. Run any of them and watch the chain say no.</p>
                <Button href="/lab">Run an attack</Button>
              </div>
              <ul className="tries">
                {ATTACKS.map(([t, why]) => (
                  <li key={t}>
                    <span>{t}</span>
                    <span className="no">refused</span>
                    <small>{why}</small>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="sec" aria-labelledby="h-trust">
            <div className="two">
              <div>
                <h2 id="h-trust">Keys you can watch.</h2>
                <p className="muted" style={{ margin: "20px 0 30px", maxWidth: "46ch" }}>
                  The chain can&apos;t fetch Google&apos;s keys, so attesters post them. That is the one step you trust, and it happens
                  slowly and in public.
                </p>
                <Button variant="dark" href="/trust">
                  See the key registry
                </Button>
              </div>
              <dl className="keys">
                <div>
                  <dt>2 of 3 must agree</dt>
                  <dd>No single attester can add a key.</dd>
                </div>
                <div>
                  <dt>A public wait</dt>
                  <dd>Every new key waits before it works, and any attester can veto it.</dd>
                </div>
                <div>
                  <dt>Honest for now</dt>
                  <dd>Our team still holds all three attester keys. Independent attesters come next.</dd>
                </div>
              </dl>
            </div>
          </section>
        </div>
        <section className="last on-night">
          <div className="night-bg" aria-hidden="true">
            <Ribbon />
          </div>
          <div className="wrap">
            <h2>Try it with your own Google account.</h2>
            <div className="row">
              <Button size="lg" href="/app">
                Sign in with Google
              </Button>
              <Button size="lg" variant="dark" href="/features">
                See every feature
              </Button>
            </div>
          </div>
        </section>
      </main>
      <Footer flush />
    </div>
  );
}
