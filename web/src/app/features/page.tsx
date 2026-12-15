import Link from "next/link";
import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import { BorderBeam } from "@/components/ui/border-beam";
import { CHAIN_ID, REALMS, realmUrl } from "@/lib/config";

export const metadata = { title: "Everything Totient does · Totient" };

type Feature = { title: string; what: string; how: string; see: { label: string; href: string; external?: boolean }[] };

const FEATURES: Feature[] = [
  {
    title: "Google sign-in, verified on chain",
    what: "The login realm checks the RS256 signature of Google's ID token itself, with crypto/modexp. No oracle vouches for you.",
    how: "17 rules run inside one transaction: shape, base64, header, strict JSON, registry key, RS256, issuer, audience, times, subject, nonce, session window, replay and identity.",
    see: [{ label: "See each rule pass", href: "/app" }],
  },
  {
    title: "No wallet, no seed phrase",
    what: "Your browser makes a one-time ed25519 session key. Google's token names it in the nonce, so the session belongs to this tab only.",
    how: "The key never leaves the tab. Sessions last 30 minutes and can never outlive the token.",
    see: [{ label: "Your session panel", href: "/app" }],
  },
  {
    title: "Signatures that can't be reused",
    what: "Every action is signed over the chain, the login realm, the realm allowed to use it, the action and a sequence number.",
    how: "So a signature works once, for one thing, in one realm, on one chain.",
    see: [
      { label: "See the bytes you sign", href: "/poll" },
      { label: "Try to reuse them", href: "/app#break" },
    ],
  },
  {
    title: "One vote per Google account",
    what: "The demo poll asks the login realm which Google account signed each vote, and counts it once.",
    how: "A second session for the same account is the same identity, so it is refused.",
    see: [{ label: "Demo poll", href: "/poll" }],
  },
  {
    title: "Any realm can use it",
    what: "The guestbook is a separate realm that imports Totient in a few lines: Authorize for sessions, IdentityOf for linked wallets.",
    how: "It never handles tokens. It gets an opaque identity and trusts it because the login realm checked everything.",
    see: [
      { label: "Guestbook", href: "/guestbook" },
      { label: "Integration guide", href: "https://github.com/lazyKid64/Totient/blob/main/docs/INTEGRATE.md", external: true },
    ],
  },
  {
    title: "Optional wallet link",
    what: "Link an Adena wallet to your Google identity. It takes the wallet and a fresh sign-in together.",
    how: "Realms can then map that address to your Google account, and the other way round.",
    see: [{ label: "Link from the sign-in page", href: "/app" }],
  },
  {
    title: "Attack Lab",
    what: "15 forged or malformed tokens plus one honest control, each run through the login realm's own Verify on chain.",
    how: "Results and block heights are recorded in the lab realm, and anyone can run them again.",
    see: [{ label: "Attack Lab", href: "/lab" }],
  },
  {
    title: "Key registry with a public delay",
    what: "The chain cannot fetch Google's keys, so attesters post them. A new key waits out a public delay (shown live on the Trust page), can be vetoed, and expires after 30 days.",
    how: "This is the one trusted step, and it is visible and slow on purpose.",
    see: [{ label: "Keys, delay and log", href: "/trust" }],
  },
  {
    title: "A relayer that cannot cheat",
    what: "A relayer pays gas so you need no wallet. It only forwards what your session key signed.",
    how: "Before paying, it runs the same checks off chain, so doomed transactions never cost gas.",
    see: [{ label: "See who pays", href: "/poll" }],
  },
  {
    title: "No email, name or photo on chain",
    what: "Totient asks Google for the openid scope only, so the token has no email, name or photo.",
    how: "Google's account number (sub) is public in the login transaction, so identities are pseudonymous, not anonymous. Hiding it needs a zero-knowledge proof, which is on the roadmap.",
    see: [{ label: "Decode your token", href: "/app" }],
  },
  {
    title: "Measured gas",
    what: `Every number is measured on ${CHAIN_ID} or on a node running the same gno version.`,
    how: "A full RS256 verification costs about 5.1M gas: under 0.2% of a block.",
    see: [{ label: "Gas and limits", href: "/gas" }],
  },
  {
    title: "Open on chain",
    what: "Every realm renders its own state, so nothing here depends on trusting this website.",
    how: "Read the same data straight from the chain.",
    see: [
      { label: "Login realm", href: realmUrl(REALMS.login), external: true },
      { label: "Key registry", href: realmUrl(REALMS.keys), external: true },
      { label: "Poll", href: realmUrl(REALMS.poll), external: true },
      { label: "Lab", href: realmUrl(REALMS.lab), external: true },
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div className="stage">
      <FlowBackground height={1600} seed={31} />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <h1 className="hd" style={{ fontSize: 40, margin: "0 0 8px" }}>
          Everything Totient does
        </h1>
        <p className="muted" style={{ margin: "0 0 32px", maxWidth: 720 }}>
          Each feature below links to the place where you can see it working on {CHAIN_ID}, with real values from the chain.
        </p>
        <div className="grid2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 340px), 1fr))", gridAutoRows: "1fr" }}>
          {FEATURES.map((f, i) => (
            <BorderBeam key={f.title} className="grid min-w-0 rounded-2xl" speed={7} delay={-i * 0.9} length={12}>
              <section className="card feature">
                <h2 className="hd">{f.title}</h2>
                <p>{f.what}</p>
                <p className="muted" style={{ fontSize: 14 }}>
                  {f.how}
                </p>
                <p className="links">
                  {f.see.map((s) =>
                    s.external ? (
                      <a
                        key={s.label}
                        className="btn"
                        style={{ padding: "9px 16px", fontSize: 13 }}
                        href={s.href}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {s.label} ↗
                      </a>
                    ) : (
                      <Link key={s.label} className="btn" style={{ padding: "9px 16px", fontSize: 13 }} href={s.href}>
                        {s.label}
                      </Link>
                    ),
                  )}
                </p>
              </section>
            </BorderBeam>
          ))}
        </div>
      </main>
    </div>
  );
}
