import AppBar from "@/components/AppBar";
import Footer from "@/components/Footer";
import SignIn from "./SignIn";

export const metadata = { title: "Sign in · Totient" };

export default function AppPage() {
  return (
    <div className="stage">
      <AppBar />
      <main className="wrap" style={{ paddingTop: 56, paddingBottom: 24 }}>
        <SignIn />
      </main>
      <Footer />
    </div>
  );
}
