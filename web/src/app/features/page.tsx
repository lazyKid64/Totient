import Link from "next/link";
import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { CHAIN_ID } from "@/lib/config";
import { FEATURE_GROUPS } from "@/lib/features";

export const metadata = { title: "Everything Totient does · Totient" };

export default function FeaturesPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 24 }}>
        <PageBanner eyebrow={`Live on ${CHAIN_ID}`} title="Everything Totient does" maxWidth={640}>
          Each feature links to the place where you can see it working.
        </PageBanner>
        {FEATURE_GROUPS.map((g) => (
          <section key={g.title} className="fgroup">
            <h2>{g.title}</h2>
            <ul>
              {g.items.map((f) => (
                <li key={f.title}>
                  <h3>{f.title}</h3>
                  <p>{f.what}</p>
                  {f.external || f.hard ? (
                    <a href={f.href} {...(f.external ? { target: "_blank", rel: "noreferrer" } : {})}>
                      {f.label}
                    </a>
                  ) : (
                    <Link href={f.href}>{f.label}</Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
      <Footer />
    </div>
  );
}
