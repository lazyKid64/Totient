import AppBar from "@/components/AppBar";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { ACCOUNT_ENABLED, CHAIN_ID } from "@/lib/config";
import AccountClient from "./Account";
import GiftLinks from "./GiftLinks";
import History from "./History";

export const metadata = { title: "Totient Account · GNOT Escrow" };

export default function AccountPage() {
  return (
    <div className="stage">
      <AppBar />
      <main className="wrap" style={{ paddingTop: 56, paddingBottom: 24 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · totient/account`} title="Totient Account">
          A standalone GNOT escrow realm keyed by your Google identity. Fund anyone via their share link, spend from a browser session with
          no wallet, or withdraw directly with a linked Adena wallet.
        </PageBanner>
        <AccountClient />
        {ACCOUNT_ENABLED && (
          <div style={{ marginTop: 24, display: "grid", gap: 24 }}>
            <GiftLinks />
            <History />
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
