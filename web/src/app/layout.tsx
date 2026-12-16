import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import PromptAlertHost from "@/components/PromptAlertHost";
import "./globals.css";
import "./theme.css";

// Served from our own site: next/font downloads them once at build time.
const sans = Geist({ subsets: ["latin"], variable: "--font-geist" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "Totient: Google sign-in verified on Gno.land",
  description:
    "Sign in to Gno.land realms with Google. The RS256 token is verified on chain with native modexp: no wallet, no seed phrase.",
  metadataBase: new URL("https://totient-phi.vercel.app"),
  openGraph: {
    title: "Totient: Google sign-in verified on Gno.land",
    description: "No wallet. No seed phrase. Google's signature checked directly inside a Gno contract.",
    url: "/",
    siteName: "Totient",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "Totient: No Wallet. No Seed Phrase." }],
  },
  twitter: { card: "summary_large_image", images: ["/og.jpg"] },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        {children}
        <PromptAlertHost />
      </body>
    </html>
  );
}
