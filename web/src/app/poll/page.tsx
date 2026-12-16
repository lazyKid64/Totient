import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID, VERSION } from "@/lib/config";
import Polls from "./Polls";

export const metadata = { title: "Demo poll · Totient" };

export default function PollPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · poll/${VERSION}`} title="Demo poll" maxWidth={680}>
          One vote per Google account, counted on chain. Your browser&apos;s session key signs the vote; the poll realm asks the login realm
          which Google account signed it. No wallet pop-up, no gas from you.
        </PageBanner>
        <Polls />
      </main>
      <Footer />
    </div>
  );
}
