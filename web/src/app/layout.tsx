import type { Metadata } from "next";
import PromptAlertHost from "@/components/PromptAlertHost";
import "./globals.css";

export const metadata: Metadata = {
  title: "Totient: Google sign-in verified on Gno.land",
  description:
    "Sign in to Gno.land realms with Google. The RS256 token is verified on chain with native modexp: no wallet, no seed phrase.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <PromptAlertHost />
      </body>
    </html>
  );
}
