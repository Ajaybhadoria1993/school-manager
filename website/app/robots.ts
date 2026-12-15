import type { MetadataRoute } from "next";
import { absolute } from "@/lib/seo";

export const dynamic = "force-static";

// The public pages may be read by search engines and AI assistants alike. The app's pages need a sign-in and are not for indexing.
export default function robots(): MetadataRoute.Robots {
  const disallow = ["/api/", "/dashboard", "/login", "/reset-password", "/accept-invite", "/set-password", "/driver-track", "/phone-upload", "/onboarding"];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      { userAgent: ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "Applebot-Extended"], allow: "/", disallow },
    ],
    sitemap: absolute("/sitemap.xml"),
  };
}
