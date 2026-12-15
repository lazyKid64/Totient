import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import VerifyIt from "./VerifyIt";

export const metadata = { title: "Public proof of an identity · Totient" };

export default function VerifyPage() {
  return (
    <div className="stage">
      <FlowBackground height={1200} seed={31} />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <h1 className="hd" style={{ fontSize: 40, margin: "0 0 8px" }}>
          Public proof
        </h1>
        <p className="muted" style={{ margin: "0 0 32px", maxWidth: 780 }}>
          Paste a Totient identity (64 hex characters) or a g1 wallet linked to one, and see everything the chain holds for it, read live
          from the realms. An identity is a hash of Google&apos;s issuer, this app&apos;s client ID and the account number: no email, name
          or photo is ever stored.
        </p>
        <VerifyIt />
      </main>
    </div>
  );
}
