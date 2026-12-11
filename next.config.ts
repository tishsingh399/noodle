import type { NextConfig } from "next";

// PAGES=1 builds the static web version for GitHub Pages (served under /noodle); NATIVE=1 builds the same
// static files for the Mac app (mac/). Static export can't send headers or use cache components, so those stay local-only.
// Each static build gets its own folder: sharing .next with the local server breaks the Dock app at :4117.
const pages = process.env.PAGES === "1";
const native = process.env.NATIVE === "1";
const basePath = pages ? "/noodle" : "";

const nextConfig: NextConfig = pages || native
  ? {
      output: "export",
      distDir: native ? "out-native" : "out",
      basePath,
      env: { NEXT_PUBLIC_BASE_PATH: basePath },
      turbopack: {
        rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
      },
    }
  : {
      distDir: ".next-local", // its own folder, so a static build can never break the running app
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
