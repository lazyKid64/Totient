import AppBar from "@/components/AppBar";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID } from "@/lib/config";
import BuildIt from "./BuildIt";

export const metadata = { title: "Add Google sign-in to your realm · Totient" };

export default function BuildPage() {
  return (
    <div className="stage">
      <AppBar />
      <main className="wrap" style={{ paddingTop: 56, paddingBottom: 24 }}>
        <PageBanner
          eyebrow={`${CHAIN_ID} · realm builder`}
          title={
            <>
              Add Google <span style={{ whiteSpace: "nowrap" }}>sign-in</span> to your realm
            </>
          }
        >
          Pick what you are building. You get the Gno code to paste, and the exact bytes a user&apos;s session key will sign for it, built
          by the same code the app uses. Your realm never sees a token, an email or a name: it gets one verified identity per Google
          account.
        </PageBanner>
        <BuildIt />
      </main>
      <Footer />
    </div>
  );
}
