import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Footer from "@/components/Footer";
import SignIn from "./SignIn";

export const metadata = { title: "Sign in · Totient" };

export default function AppPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <SignIn />
      </main>
      <Footer />
    </div>
  );
}
