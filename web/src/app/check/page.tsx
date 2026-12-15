import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import CheckIt from "./CheckIt";

export const metadata = { title: "Check a login yourself · Totient" };

export default function CheckPage() {
  return (
    <div className="stage">
      <FlowBackground height={1200} seed={23} />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <h1 className="hd" style={{ fontSize: 40, margin: "0 0 8px" }}>
          Don&apos;t trust us. Check it yourself.
        </h1>
        <p className="muted" style={{ margin: "0 0 32px", maxWidth: 780 }}>
          Paste the hash of any Totient sign-in. Your browser downloads the raw transaction, checks that it hashes to what you pasted,
          decodes it, fetches Google&apos;s public keys straight from Google, and re-verifies the RS256 signature and every rule the realm
          applied. Our server only relays public bytes, and it can&apos;t change them without the hash check failing.
        </p>
        <CheckIt />
      </main>
    </div>
  );
}
