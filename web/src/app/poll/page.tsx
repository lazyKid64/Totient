import AppBar from "@/components/AppBar";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID, VERSION } from "@/lib/config";
import Polls from "./Polls";

export const metadata = { title: "Demo poll · Totient" };

export default function PollPage() {
  return (
    <div className="stage">
      <AppBar />
      <main className="wrap" style={{ paddingTop: 56, paddingBottom: 24 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · poll/${VERSION}`} title="Demo poll">
          One vote per Google account, counted on chain. Your browser&apos;s session key signs the vote; the poll realm asks the login realm
          which Google account signed it. No wallet pop-up, no gas from you.
        </PageBanner>
        <Polls />
      </main>
      <Footer />
    </div>
  );
}
