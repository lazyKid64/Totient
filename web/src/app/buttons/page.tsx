import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import PageBanner from "@/components/PageBanner";
import ButtonDemo from "./ButtonDemo";

export const metadata = { title: "Buttons · Totient preview", robots: { index: false } };

/** Preview page, not linked from the site: the button in every form it has. */
export default function ButtonsPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <PageBanner title="The button" maxWidth={640}>
          Point at any of them. On the real site, the take-off plays only after a payment, gift, vote or signature succeeds.
        </PageBanner>
        <ButtonDemo />
      </main>
    </div>
  );
}
