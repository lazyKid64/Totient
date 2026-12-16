import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { ACCOUNT_ENABLED, CHAIN_ID } from "@/lib/config";
import AccountClient from "./Account";
import GiftLinks from "./GiftLinks";

export const metadata = { title: "Totient Account · GNOT Escrow" };

export default function AccountPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · totient/account`} title="Totient Account" maxWidth={740}>
          A standalone GNOT escrow realm keyed by your Google identity. Fund anyone via their share link, spend from a browser session with
          no wallet, or withdraw directly with a linked Adena wallet.
        </PageBanner>
        <AccountClient />
        {ACCOUNT_ENABLED && (
          <div style={{ marginTop: 24 }}>
            <GiftLinks />
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
