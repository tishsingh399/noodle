import type { NextConfig } from "next";

// PAGES=1 builds the static web version for GitHub Pages (served under /noodle).
// Static export can't send headers or use cache components, so those stay local-only.
const pages = process.env.PAGES === "1";
const basePath = pages ? "/noodle" : "";

const nextConfig: NextConfig = pages
  ? {
      output: "export",
      basePath,
      env: { NEXT_PUBLIC_BASE_PATH: basePath },
      turbopack: {
        rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
      },
    }
  : {
      // Basic security headers; notes never leave the browser.
      async headers() {
        return [{
          source: "/:path*",
          headers: [
            { key: "X-Content-Type-Options", value: "nosniff" },
            { key: "X-Frame-Options", value: "DENY" },
            { key: "Referrer-Policy", value: "no-referrer" },
            { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ],
        }];
      },
      cacheComponents: true,
      partialPrefetching: true,
      turbopack: {
        rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
      },
    };

export default nextConfig;
