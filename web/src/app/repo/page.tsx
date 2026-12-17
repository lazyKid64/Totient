import { notFound } from "next/navigation";
import AppBar from "@/components/AppBar";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID, REPO_ENABLED } from "@/lib/config";
import Releases from "./Releases";

export const metadata = { title: "GitHub repo identity · Totient" };

export default function RepoPage() {
  if (!REPO_ENABLED) notFound();
  return (
    <div className="stage">
      <AppBar />
      <main className="wrap" style={{ paddingTop: 56, paddingBottom: 24 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · totient/repo`} title="GitHub repo identity">
          A GitHub workflow can act on chain with no private key. GitHub signs a token that names the repository, branch and commit, and a
          Gno realm checks that signature itself.
        </PageBanner>
        <Releases />
      </main>
      <Footer />
    </div>
  );
}
