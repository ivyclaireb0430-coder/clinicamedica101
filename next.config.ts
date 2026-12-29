import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // deploy/build.sh builds into a separate folder while the old version keeps running, then swaps it in.
  // Building straight into .next deleted the running app's files and broke pages until the restart.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Lab results and signed consent forms are uploaded through server actions (10 MB max per file).
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default nextConfig;
