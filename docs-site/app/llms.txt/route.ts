import { ARTICLES, CATEGORIES } from "@/lib/help/index.ts";
import { absolute } from "@/lib/seo.ts";
import { SITE } from "@/lib/site.ts";

export const dynamic = "force-static";

/** A short map of the help guide for AI assistants (llmstxt.org), written from the same data as the pages. */
export function GET() {
  const text = `# ${SITE.name}

> ${SITE.description}

${SITE.product} is school management software for Indian schools, made by ${SITE.company}. Website: ${SITE.main}. Support: ${SITE.email}, ${SITE.phone}. Each guide below is also plain Markdown; the steps were replayed in the app on the date written in it.

${CATEGORIES.map((c) => `## ${c.title}\n${ARTICLES.filter((a) => a.category === c.id).map((a) => `- [${a.title}](${absolute(`/md/${a.slug}.md`)}): ${a.summary}`).join("\n")}`).join("\n\n")}

## Optional
- [All guides in one file](${absolute("/llms-full.txt")})
`;
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
