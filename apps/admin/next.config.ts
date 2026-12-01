import type { NextConfig } from "next";

const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";

/**
 * The staff admin. Everything here is behind sign-in and MFA, so every page is dynamic and nothing
 * is cached or indexed. It frames only the store's preview pages, and nothing may frame it.
 */
const nextConfig: NextConfig = {
  // Browser console forwarding writes to .next/dev/logs on every page load, which re-triggered
  // Turbopack rebuilds and reloaded open pages in a loop. Read browser logs in the browser.
  logging: { browserToTerminal: false },
  reactCompiler: true,
  poweredByHeader: false,
  transpilePackages: ["@alert/core", "@alert/content", "@alert/db", "@alert/tokens"],
  experimental: {
    // Banner uploads: up to 15 MB of original photo, plus multipart overhead.
    serverActions: { bodySizeLimit: "16mb" },
  },
  images: {
    remotePatterns: process.env.NEXT_PUBLIC_SUPABASE_URL
      ? [new URL(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/**`)]
      : [],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: `frame-ancestors 'none'; frame-src ${webOrigin}` },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
