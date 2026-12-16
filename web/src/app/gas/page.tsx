import AppBar from "@/components/AppBar";
import FlowBackground from "@/components/FlowBackground";
import Footer from "@/components/Footer";
import PageBanner from "@/components/PageBanner";
import { BorderBeam } from "@/components/ui/border-beam";
import { CHAIN_ID } from "@/lib/config";

export const metadata = { title: "Gas and limits · Totient" };

// Measured numbers. onyx-1 rows come from transactions on the live testnet;
// the rest from tools/run_flow_integration.py on a gno v1.8.1-rc.1 node, the
// version onyx-1 runs.
const GAS: [string, string, string][] = [
  ["RS256 verification of a real signature", "onyx-1, block 1,733,645", "5,105,715"],
  ["Same signature, one byte changed (refused)", "onyx-1, block 1,733,648", "4,409,820"],
  ["Login: parse, RS256, claims, nonce, session", "gno v1.8.1-rc.1 node", "25,432,667"],
  ["Vote: ed25519 session signature, one per account", "onyx-1, block 1,762,995", "10,016,633"],
  ["Attack Lab: one attack, recorded", "gno v1.8.1-rc.1 node", "19.7M – 22.6M"],
];

const LIMITS: [string, string][] = [
  [
    "Not a chain account",
    "A Totient identity is checked by realms that call Authorize. It holds no coins and signs no transactions by itself. Users who want both can link a wallet.",
  ],
  [
    "Identities are linkable",
    "Without zero-knowledge proofs the token is public, so one Google account maps to one identity across realms. Totient asks only for the openid scope, so no email, name or photo is ever on chain.",
  ],
  [
    "Attesters are trusted for keys",
    "Google publishes its keys over the web, which the chain can't read. The quorum, the public delay, vetoes and key expiry limit the damage; they don't remove it.",
  ],
  ["One vote per Google account", "This raises the cost of fake votes. It is not proof of personhood: new Google accounts are cheap."],
  [
    "Relayer for wallet-less users",
    "Transactions from users without a wallet come from one relayer address that pays the gas. It can refuse service, but it cannot forge a login or a vote: the realm checks every signature.",
  ],
  ["Google only, testnet only", "Other providers (Apple, Microsoft) use the same RS256 flow and could be added as more issuers."],
];

export default function GasPage() {
  return (
    <div className="stage">
      <FlowBackground />
      <AppBar />
      <main className="wrap" style={{ paddingTop: 64, paddingBottom: 96, display: "grid", gap: 24 }}>
        <PageBanner eyebrow={`${CHAIN_ID} · gas & limits`} title="What it costs, and what it can't do" maxWidth={760} marginBottom={0}>
          RSA-2048 runs on chain through Gno&apos;s native <span className="mono">crypto/modexp</span>; SHA-256 and ed25519 are native too.
          Parsing the token is pure Gno. Every number below is measured, not estimated.
        </PageBanner>
        <BorderBeam className="grid min-w-0 rounded-2xl" speed={7} length={11}>
          <section className="card" style={{ padding: 0, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--muted)", fontSize: 12 }}>
                  <th style={th}>Transaction</th>
                  <th style={th}>Measured on</th>
                  <th style={{ ...th, textAlign: "right" }}>Gas used</th>
                </tr>
              </thead>
              <tbody>
                {GAS.map(([what, where, gas]) => (
                  <tr key={what} style={{ borderTop: "1px solid var(--line)" }}>
                    <td style={td}>{what}</td>
                    <td style={{ ...td, color: "var(--muted)" }}>{where}</td>
                    <td style={{ ...td, textAlign: "right" }} className="mono">
                      {gas}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </BorderBeam>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          A login fits well inside one transaction: onyx-1 blocks hold 3 billion gas, and a login uses under 1% of that.
        </p>
        <h2 className="hd" style={{ fontSize: 24, margin: "16px 0 0" }}>
          Honest limits
        </h2>
        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
          {LIMITS.map(([t, d], i) => (
            <BorderBeam key={t} className="grid min-w-0 rounded-2xl" speed={7} delay={-i * 1.15} length={12}>
              <section className="card" style={{ padding: 20 }}>
                <h3 className="hd" style={{ fontSize: 17, margin: "0 0 6px" }}>
                  {t}
                </h3>
                <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                  {d}
                </p>
              </section>
            </BorderBeam>
          ))}
        </div>
      </main>
      <Footer />
    </div>
  );
}

const th: React.CSSProperties = { padding: "14px 18px", fontWeight: 600 };
const td: React.CSSProperties = { padding: "14px 18px" };
