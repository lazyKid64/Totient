import { createHash } from "node:crypto";
import { LANDING_HTML } from "./landing";
import { SECURITY_HEADERS } from "@/lib/security-headers";

// The home page is the locked landing design, served as one static document.
// Its only script is inline, so the policy allows exactly that script by hash
// and nothing else.
const scripts = [...LANDING_HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  (m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`,
);
const CSP = [
  "default-src 'self'",
  `script-src ${scripts.join(" ")}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export function GET() {
  return new Response(LANDING_HTML, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "content-security-policy": CSP,
      ...Object.fromEntries(SECURITY_HEADERS.map((h) => [h.key, h.value])),
    },
  });
}
