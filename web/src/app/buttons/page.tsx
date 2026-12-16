import AppBar from "@/components/AppBar";
import PageBanner from "@/components/PageBanner";
import ButtonDemo from "./ButtonDemo";

export const metadata = { title: "Buttons · Totient preview", robots: { index: false } };

/** Preview page, not linked from the site: the button in every form it has. */
export default function ButtonsPage() {
  return (
    <div className="stage">
      <AppBar />
      <main className="wrap" style={{ paddingTop: 56, paddingBottom: 24 }}>
        <PageBanner title="The button">
          Point at any of them. On the real site, the take-off plays only after a payment, gift, vote or signature succeeds.
        </PageBanner>
        <ButtonDemo />
      </main>
    </div>
  );
}
