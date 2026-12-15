import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const adminOrigin = process.env.ADMIN_ORIGIN;

const nextConfig: NextConfig = {
  // Browser console forwarding writes to .next/dev/logs on every page load, which re-triggered
  // Turbopack rebuilds and reloaded open pages in a loop. Read browser logs in the browser.
  logging: { browserToTerminal: false },
  // Dev only: the phone reaches this server at 127.0.0.1 through adb reverse. Without this, Next
  // refuses its dev connection from that hostname and pages opened there keep reloading.
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  // The PDF routes read their fonts and logo from disk: ship them with those functions.
  outputFileTracingIncludes: { "/api/v1/orders/*": ["./assets/**/*"] },
  // Shared workspace packages ship TypeScript source.
  transpilePackages: ["@alert/core", "@alert/content", "@alert/db", "@alert/payments", "@alert/tokens"],
  images: {
    // CMS images, and only from our own media bucket. Shoppers load them through /_next/image.
    remotePatterns: supabaseUrl ? [new URL(`${supabaseUrl}/storage/v1/object/public/media/**`)] : [],
  },
  async headers() {
    return [
      // Nothing in the store may be framed by another site (clickjacking)...
      {
        source: "/((?!preview/).*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      // ...except CMS previews, which only the admin may frame.
      {
        source: "/preview/:path*",
        headers: [
          { key: "Content-Security-Policy", value: `frame-ancestors ${adminOrigin ?? "'none'"}` },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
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
