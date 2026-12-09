import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import SignIn from "./SignIn";

export const metadata = { title: "Sign in · Totient" };

export default function AppPage() {
  return (
    <div className="stage">
      <FlowBackground height={1100} />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <SignIn />
      </main>
    </div>
  );
}
