import type { MetadataRoute } from "next";

// Lets people add Squadle to their home screen as an app
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Squadle",
    short_name: "Squadle",
    description: "Shared schedule with the squad.",
    start_url: "/homepage",
    display: "standalone",
    background_color: "#E6EEFF",
    theme_color: "#1D2B53",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
