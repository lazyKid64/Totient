import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import AccountClient from "./Account";

export const metadata = { title: "Totient Account · GNOT Escrow" };

export default function AccountPage() {
  return (
    <div className="stage">
      <FlowBackground height={1200} seed={37} />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <h1 className="hd" style={{ fontSize: 40, margin: "0 0 8px" }}>
          Totient Account
        </h1>
        <p className="muted" style={{ margin: "0 0 32px", maxWidth: 740 }}>
          A standalone GNOT escrow realm keyed by your Google identity. Fund anyone via their share link, spend from a browser session with
          no wallet, or withdraw directly with a linked Adena wallet.
        </p>
        <AccountClient />
      </main>
    </div>
  );
}
