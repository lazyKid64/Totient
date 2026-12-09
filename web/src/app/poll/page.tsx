import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Polls from "./Polls";

export const metadata = { title: "Demo poll · Totient" };

export default function PollPage() {
  return (
    <div className="stage">
      <FlowBackground height={1100} seed={11} />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <h1 className="hd" style={{ fontSize: 40, margin: "0 0 8px" }}>
          Demo poll
        </h1>
        <p className="muted" style={{ margin: "0 0 32px", maxWidth: 680 }}>
          One vote per Google account, counted on chain. Your browser&apos;s session key signs the vote; the poll realm asks the login realm
          which Google account signed it. No wallet pop-up, no gas from you.
        </p>
        <Polls />
      </main>
    </div>
  );
}
