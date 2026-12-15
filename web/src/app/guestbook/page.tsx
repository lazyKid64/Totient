import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID, VERSION } from "@/lib/config";
import Guestbook from "./Guestbook";

export const metadata = { title: "Guestbook · Totient" };

export default function GuestbookPage() {
  return (
    <div className="stage">
      <FlowBackground height={1200} seed={23} />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · guestbook/${VERSION}`} title="Guestbook" maxWidth={720}>
          A separate realm that uses Totient, to show that any realm can. It keeps one entry per Google account. It never sees a token: it
          asks the login realm who signed, and trusts the answer.
        </PageBanner>
        <Guestbook />
      </main>
    </div>
  );
}
