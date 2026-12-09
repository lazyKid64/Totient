import { LANDING_HTML } from "./landing";

// The home page is the locked landing design, served as one static document
// (its scroll scenes run their own inline script).
export function GET() {
  return new Response(LANDING_HTML, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
