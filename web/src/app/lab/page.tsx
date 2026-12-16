import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID } from "@/lib/config";
import Lab from "./Lab";

export const metadata = { title: "Attack Lab · Totient" };

export default function LabPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · totient/lab`} title="Attack Lab" maxWidth={760}>
          The known ways to fool an RSA or JWT verifier, each aimed at one rule. Press Run and the chain checks the token with the login
          realm&apos;s own <span className="mono">Verify</span>, the code <span className="mono">Login</span> uses, and records its answer
          in a block. The lab&apos;s signing key is not in the key registry, so these tokens can never open a session.
        </PageBanner>
        <Lab />
      </main>
      <Footer />
    </div>
  );
}
