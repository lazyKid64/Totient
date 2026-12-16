import type { Metadata } from "next";
import ButtonSwitch from "@/components/ButtonSwitch";
import PromptAlertHost from "@/components/PromptAlertHost";
import "./globals.css";
import "./silver.css";

export const metadata: Metadata = {
  title: "Totient: Google sign-in verified on Gno.land",
  description:
    "Sign in to Gno.land realms with Google. The RS256 token is verified on chain with native modexp: no wallet, no seed phrase.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-btn="keystone">
      <body>
        {children}
        {process.env.NEXT_PUBLIC_UI_PREVIEW === "1" && <ButtonSwitch />}
        <PromptAlertHost />
      </body>
    </html>
  );
}
