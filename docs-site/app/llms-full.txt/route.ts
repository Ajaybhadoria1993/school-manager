import { ARTICLES } from "@/lib/help/index.ts";
import { markdown } from "@/lib/help/markdown.ts";
import { SITE } from "@/lib/site.ts";

export const dynamic = "force-static";

export function GET() {
  const text = [`# ${SITE.name}: every guide\n\n> ${SITE.description}\n`, ...ARTICLES.map((a) => markdown(a, false))].join("\n---\n\n");
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
