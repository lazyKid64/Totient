import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID, VERSION } from "@/lib/config";
import VerifyIt from "./VerifyIt";

export const metadata = { title: "Public proof of an identity · Totient" };

export default function VerifyPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · totient/${VERSION}`} title="Public proof" maxWidth={780}>
          Paste a Totient identity (64 hex characters) or a g1 wallet linked to one, and see everything the chain holds for it, read live
          from the realms. An identity is a hash of Google&apos;s issuer, this app&apos;s client ID and the account number: no email, name
          or photo is ever stored.
        </PageBanner>
        <VerifyIt />
      </main>
      <Footer />
    </div>
  );
}
