import type { MetadataRoute } from "next";
import { absolute } from "@/lib/seo.ts";

export const dynamic = "force-static";

// Everything here is public help: search engines and AI assistants may all read it.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/" },
      { userAgent: ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "Applebot-Extended"], allow: "/" },
    ],
    sitemap: absolute("/sitemap.xml"),
  };
}
