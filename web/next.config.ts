import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./src/lib/security-headers";

const isDev = process.env.NODE_ENV === "development";

// The app talks only to its own /api routes and sends the browser to Google
// for sign-in by navigation, so everything else is refused. connect-src
// 'self' and img-src stop injected script from sending anything to another
// host, and the session key is a non-extractable WebCrypto key, so it cannot
// be read out at all. Script files are hash-checked (experimental.sri).
// Inline scripts stay allowed: Next streams page data in inline scripts, and
// nonces would force every page to render per request, which cacheComponents
// (partial prerendering) does not support. The landing page sets its own,
// stricter policy in src/app/route.ts.
const cspWith = (connect: string) =>
  [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${connect}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
const CSP = cspWith("");
// /check fetches Google's public key list from the browser, so a judge does
// not have to trust our server for it. Only that page may reach Google.
const CHECK_CSP = cspWith(" https://www.googleapis.com");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The end-to-end test builds into its own folder (scripts/web-e2e.sh).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  experimental: { sri: { algorithm: "sha256" } },
  async headers() {
    return [
      {
        source: "/:path((?!$|check$).*)",
        headers: [{ key: "Content-Security-Policy", value: CSP }, ...SECURITY_HEADERS],
      },
      {
        source: "/check",
        headers: [{ key: "Content-Security-Policy", value: CHECK_CSP }, ...SECURITY_HEADERS],
      },
    ];
  },
};

export default nextConfig;
