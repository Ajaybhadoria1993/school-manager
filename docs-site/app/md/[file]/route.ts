import { ARTICLES, articleBySlug } from "@/lib/help/index.ts";
import { markdown } from "@/lib/help/markdown.ts";

export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => ARTICLES.map((a) => ({ file: `${a.slug}.md` }));

export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const article = articleBySlug((await params).file.replace(/\.md$/, ""));
  if (!article) return new Response("Not found", { status: 404 });
  return new Response(markdown(article), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
