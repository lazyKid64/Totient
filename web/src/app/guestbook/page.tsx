import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Guestbook from "./Guestbook";

export const metadata = { title: "Guestbook · Totient" };

export default function GuestbookPage() {
  return (
    <div className="stage">
      <FlowBackground height={1200} seed={23} />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <h1 className="hd" style={{ fontSize: 40, margin: "0 0 8px" }}>
          Guestbook
        </h1>
        <p className="muted" style={{ margin: "0 0 32px", maxWidth: 720 }}>
          A separate realm that uses Totient, to show that any realm can. It keeps one entry per Google account. It never sees a token: it
          asks the login realm who signed, and trusts the answer.
        </p>
        <Guestbook />
      </main>
    </div>
  );
}
