import AppBar from "@/components/AppBar";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";

export const metadata = {
  title: "Privacy policy · Totient",
  description: "What Totient reads from Google, what goes on chain, and what our server keeps.",
};

export default function PrivacyPage() {
  return (
    <div className="stage">
      <AppBar />
      <main className="wrap" style={{ paddingTop: 56, paddingBottom: 24 }}>
        <PageBanner eyebrow="Last updated 17 December 2026" title="Privacy policy">
          Totient checks a Google sign-in inside a Gno.land smart contract. It never sees your email, name or photo, but what it puts on the
          blockchain is public and permanent.
        </PageBanner>
        <section className="card">
          <dl className="kv limits">
            <dt>What we get from Google</dt>
            <dd>
              Totient asks Google only for the <span className="mono">openid</span> scope. Google returns a signed sign-in token with your
              Google account number (<span className="mono">sub</span>), this app&apos;s ID and the token&apos;s times. It has no email,
              name, photo or contacts, and gives us no access to your Google account or your data there.
            </dd>
            <dt>What we use it for</dt>
            <dd>
              Only to sign you in and to run the actions you choose, such as voting or sending a gift. We don&apos;t sell it, show ads with
              it, or use it to profile you.
            </dd>
            <dt>What becomes public</dt>
            <dd>
              Signing in sends the token to the Gno.land blockchain, so your Google account number is visible in that transaction. Your
              votes, company votes, guestbook messages, payments, gifts and linked wallet are public too. Blockchain records can&apos;t be
              changed or deleted, by us or by anyone else.
            </dd>
            <dt>What our server keeps</dt>
            <dd>
              Short-lived counters that limit abuse: your IP address for about a minute, a hash of your Google account number for up to 24
              hours, and the hash of your sign-in token, your session&apos;s public key and your on-chain identity for up to an hour. They
              expire automatically. We keep no user database.
            </dd>
            <dt>What your browser keeps</dt>
            <dd>
              Your session key and session details, which work for an hour at most. We use no advertising or analytics cookies. You can
              clear them at any time by clearing this site&apos;s data.
            </dd>
            <dt>Who else is involved</dt>
            <dd>
              Google handles the sign-in. Vercel hosts this site and may keep its own technical logs, including IP addresses. Upstash stores
              the counters above. Gno.land&apos;s public network stores the transactions.
            </dd>
            <dt>Your choices</dt>
            <dd>
              You can look around without signing in. Signing out ends your session on chain. You can remove Totient in your{" "}
              <a href="https://myaccount.google.com/connections">Google Account connections</a>. That stops future use, but earlier
              transactions stay on the blockchain.
            </dd>
            <dt>Questions</dt>
            <dd>
              Open an issue on <a href="https://github.com/lazyKid64/Totient/issues">GitHub</a>. Issues are public, so please don&apos;t
              include personal details. We&apos;ll update this page and its date if anything changes.
            </dd>
          </dl>
        </section>
      </main>
      <Footer />
    </div>
  );
}
