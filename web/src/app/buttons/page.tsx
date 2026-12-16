import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { BUTTON_STYLES } from "@/components/buttonStyles";

export const metadata = { title: "Button designs · Totient preview" };

export default function ButtonsPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96 }}>
        <PageBanner title="Pick a button" maxWidth={640}>
          Five rectangular designs. Hover and press them, then use the switch at the bottom to see one across the whole site.
        </PageBanner>
        <div style={{ display: "grid", gap: 18 }}>
          {BUTTON_STYLES.map((b) => (
            <section key={b.id} data-btn={b.id} className="opt">
              <div>
                <h2 className="hd">{b.name}</h2>
                <p className="muted">{b.what}</p>
              </div>
              <div className="opt__demo">
                <button className="btn primary">Sign in with Google</button>
                <button className="btn">Build a realm</button>
                <button className="btn primary" disabled>
                  Working…
                </button>
              </div>
              <div className="opt__demo on-night">
                <button className="btn primary">Sign in with Google</button>
                <button className="btn">Build a realm</button>
              </div>
            </section>
          ))}
        </div>
      </main>
      <Footer />
    </div>
  );
}
