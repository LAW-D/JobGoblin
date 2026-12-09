import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "JobGoblin", short_name: "JobGoblin", description: "The AI career coach for students.",
    start_url: "/app", display: "standalone", background_color: "#fbfaf6", theme_color: "#2f6b3a",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  };
}
