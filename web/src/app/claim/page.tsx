import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID } from "@/lib/config";
import ClaimIt from "./ClaimIt";

export const metadata = { title: "Claim your GNOT · Totient" };

export default function ClaimPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · claim link`} title="Someone sent you GNOT" maxWidth={740}>
          Sign in with Google and the GNOT lands in your Totient Account. No wallet, no seed phrase, no gas.
        </PageBanner>
        <ClaimIt />
      </main>
      <Footer />
    </div>
  );
}
