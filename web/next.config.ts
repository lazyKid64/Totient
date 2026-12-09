import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The end-to-end test builds into its own folder (scripts/web-e2e.sh).
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
