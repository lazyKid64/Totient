import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import BuildIt from "./BuildIt";

export const metadata = { title: "Add Google sign-in to your realm · Totient" };

export default function BuildPage() {
  return (
    <div className="stage">
      <FlowBackground height={1200} seed={41} />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <h1 className="hd" style={{ fontSize: 40, margin: "0 0 8px" }}>
          Add Google sign-in to your realm
        </h1>
        <p className="muted" style={{ margin: "0 0 32px", maxWidth: 780 }}>
          Pick what you are building. You get the Gno code to paste, and the exact bytes a user&apos;s session key will sign for it, built
          by the same code the app uses. Your realm never sees a token, an email or a name: it gets one verified identity per Google
          account.
        </p>
        <BuildIt />
      </main>
    </div>
  );
}
