import type { MetadataRoute } from "next";
import { FEATURES } from "@/lib/features";
import { absolute } from "@/lib/seo";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages: [string, number][] = [
    ["/", 1],
    ["/features", 0.9],
    ...FEATURES.map((f): [string, number] => [`/features/${f.slug}`, 0.8]),
    ["/pricing", 0.9],
    ["/security", 0.6],
    ["/faq", 0.7],
    ["/about", 0.5],
    ["/contact", 0.7],
    ["/privacy", 0.3],
    ["/terms", 0.3],
    ["/refund-policy", 0.3],
    ["/data-deletion", 0.3],
  ];
  return pages.map(([path, priority]) => ({ url: absolute(path), priority, changeFrequency: "monthly" }));
}
