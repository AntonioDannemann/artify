import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Artify",
    short_name: "Artify",
    description: "Scan a landmark or artwork and learn its story.",
    start_url: "/",
    display: "standalone",
    background_color: "#ecedea",
    theme_color: "#1b2430",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
