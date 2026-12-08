import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Noodle",
    short_name: "Noodle",
    description: "Fast notes with blocks and databases",
    start_url: "/",
    display: "standalone",
    background_color: "#1d1d1f",
    theme_color: "#ffffff",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
