import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site.ts";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return { name: SITE.name, short_name: "Help", start_url: "/", display: "browser", background_color: "#ffffff", theme_color: "#033083", icons: [{ src: "/brand/logo-mark.svg", sizes: "any", type: "image/svg+xml" }] };
}
