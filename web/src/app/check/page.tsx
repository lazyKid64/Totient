import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID } from "@/lib/config";
import CheckIt from "./CheckIt";

export const metadata = { title: "Check a login yourself · Totient" };

export default function CheckPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · client verifier`} title="Don't trust us. Check it yourself." maxWidth={780}>
          Paste the hash of any Totient sign-in. Your browser downloads the raw transaction, checks that it hashes to what you pasted,
          decodes it, fetches Google&apos;s public keys straight from Google, and re-verifies the RS256 signature and every rule the realm
          applied. Our server only relays public bytes, and it can&apos;t change them without the hash check failing.
        </PageBanner>
        <CheckIt />
      </main>
      <Footer />
    </div>
  );
}
