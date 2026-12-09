import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Trust from "./Trust";

export const metadata = { title: "Who you are trusting · Totient" };

export default function TrustPage() {
  return (
    <div className="stage">
      <FlowBackground height={1200} seed={17} />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <h1 className="hd" style={{ fontSize: 40, margin: "0 0 8px" }}>
          Who you are trusting
        </h1>
        <p className="muted" style={{ margin: "0 0 32px", maxWidth: 780 }}>
          The chain can&apos;t fetch Google&apos;s public keys itself, so attesters post them. A key becomes usable only after enough
          attesters agree and a public delay passes, during which any attester can veto it. Everything else is checked on chain.
        </p>
        <Trust />
      </main>
    </div>
  );
}
