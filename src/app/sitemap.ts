import type { MetadataRoute } from "next";
import { SITE_URL as SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/about", "/security", "/sources", "/privacy", "/login"].map((p) => ({ url: SITE + p, changeFrequency: "monthly", priority: p ? 0.6 : 1 }));
}
