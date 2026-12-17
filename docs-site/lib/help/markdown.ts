// The guides as plain Markdown, for AI assistants (llms.txt, llms-full.txt, /md/<guide>.md).
import { SITE } from "../site.ts";
import { checkedOn, shot } from "./meta.ts";
import type { Article } from "./types.ts";

export function markdown(article: Article, pictures = true): string {
  const day = checkedOn(article.slug);
  const lines = [
    `# ${article.title}`,
    "",
    article.summary,
    "",
    `- Page: ${SITE.url}/${article.slug}`,
    `- Who can do this: ${article.who}`,
    ...(day ? [`- Steps checked in the app: ${day}`] : []),
    "",
    "## Steps",
    "",
    ...article.steps.flatMap((s, i) => [`${i + 1}. **${s.title}.** ${s.text}`, ...(pictures ? [`   ![Step ${i + 1}: ${s.title}](${SITE.url}${shot(article.slug, i)})`] : [])]),
  ];
  if (article.after) lines.push("", "## What happens next", "", article.after);
  if (article.tips) lines.push("", "## Good to know", "", ...article.tips.map((t) => `- ${t}`));
  if (article.faqs) lines.push("", "## Questions people ask", "", ...article.faqs.flatMap((f) => [`### ${f.q}`, "", f.a, ""]));
  return `${lines.join("\n").trim()}\n`;
}
