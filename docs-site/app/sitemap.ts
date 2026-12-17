import type { MetadataRoute } from "next";
import { ARTICLES } from "@/lib/help/index.ts";
import { checkedOn, shot } from "@/lib/help/meta.ts";
import { absolute } from "@/lib/seo.ts";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const newest = ARTICLES.map((a) => checkedOn(a.slug) ?? "").sort().at(-1) || undefined;
  return [
    { url: absolute("/"), priority: 1, changeFrequency: "weekly", lastModified: newest },
    ...ARTICLES.map((a) => ({ url: absolute(`/${a.slug}`), priority: 0.8, changeFrequency: "monthly" as const, lastModified: checkedOn(a.slug), images: a.steps.map((_, i) => absolute(shot(a.slug, i))) })),
  ];
}
