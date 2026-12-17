import { notFound } from "next/navigation";
import AppBar from "@/components/AppBar";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID, ORG_ENABLED } from "@/lib/config";
import OrgVotes from "./OrgVotes";

export const metadata = { title: "Company votes · Totient" };

export default function OrgPage() {
  if (!ORG_ENABLED) notFound();
  return (
    <div className="stage">
      <AppBar />
      <main className="wrap" style={{ paddingTop: 56, paddingBottom: 24 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · totient/org`} title="Company votes">
          Open a vote for your company, club or team. You get one private link per person. Each person signs in with any Google account and
          votes once, and the contract refuses everyone else.
        </PageBanner>
        <OrgVotes />
      </main>
      <Footer />
    </div>
  );
}
