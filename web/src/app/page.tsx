import Link from "next/link";
import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";

// Placeholder home; the full landing page is wired in on Day 7.
export default function Home() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 120, paddingBottom: 120, textAlign: "center" }}>
        <h1 className="hd" style={{ fontSize: "clamp(40px, 7vw, 76px)", margin: "0 0 16px", lineHeight: 1.02 }}>
          Sign in to Gno.land
          <br />
          with Google.
        </h1>
        <p className="muted" style={{ fontSize: 18, maxWidth: 620, margin: "0 auto 32px" }}>
          The chain checks Google&apos;s RS256 signature itself, with native modexp. No wallet, no seed phrase, no trusted server.
        </p>
        <Link href="/app" className="btn primary">
          Try it on onyx-1
        </Link>
      </main>
    </div>
  );
}
