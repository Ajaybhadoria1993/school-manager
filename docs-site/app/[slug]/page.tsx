import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CircleCheck, UserRound } from "lucide-react";
import { JsonLd } from "@/components/JsonLd";
import { Stepper } from "@/components/Stepper";
import { ARTICLES, CATEGORIES, articleBySlug } from "@/lib/help/index.ts";
import { checkedOn, longDay, quickSteps, searchTitle, shot, smallShot } from "@/lib/help/meta.ts";
import { breadcrumbLd, guideLd, pageMeta } from "@/lib/seo.ts";
import { SITE } from "@/lib/site.ts";

export const dynamicParams = false;
export const generateStaticParams = () => ARTICLES.map((a) => ({ slug: a.slug }));

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const article = articleBySlug((await params).slug);
  return article ? pageMeta(searchTitle(article), `${article.summary} Step-by-step guide with pictures.`, `/${article.slug}`, { markdown: `/md/${article.slug}.md` }) : {};
}

export default async function HelpArticle({ params }: Params) {
  const { slug } = await params;
  const article = articleBySlug(slug);
  if (!article) notFound();
  const at = ARTICLES.indexOf(article);
  const [before, next] = [ARTICLES[at - 1], ARTICLES[at + 1]];
  const category = CATEGORIES.find((c) => c.id === article.category)!;
  const day = checkedOn(article.slug);
  const steps = article.steps.map((s, i) => ({ title: s.title, text: s.text, image: shot(article.slug, i), small: smallShot(article.slug, i) }));

  return (
    <article className="max-w-4xl">
      <JsonLd data={breadcrumbLd([{ name: article.title, path: `/${article.slug}` }])} />
      <JsonLd data={guideLd(article, category.title)} />
      <nav aria-label="Breadcrumb" className="mb-3 text-sm text-muted">
        <Link href="/" prefetch={false} className="hover:text-blue">Help</Link>
        {" / "}
        <Link href={`/#${category.id}`} prefetch={false} className="hover:text-blue">{category.title}</Link>
      </nav>
      <h1 className="text-3xl font-bold text-navy sm:text-4xl">{article.title}</h1>
      <p className="lead mt-3">{article.summary}</p>
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-soft px-3 py-1.5 font-medium text-navy">
          <UserRound className="size-4 shrink-0" aria-hidden /> Who can do this: {article.who}
        </span>
        {day && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-green-soft px-3 py-1.5 font-medium text-green">
            <CircleCheck className="size-4 shrink-0" aria-hidden /> Steps checked in the app on <time dateTime={day}>{longDay(day)}</time>
          </span>
        )}
      </div>

      {/* The direct answer first: what to do, in one glance (people in a hurry, search engines and AI assistants). */}
      <section aria-labelledby="quick" className="card mt-6 bg-canvas !p-5">
        <h2 id="quick" className="text-base font-bold text-navy">Short answer</h2>
        <ol className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-[15px]">
          {quickSteps(article).map((title, i, all) => (
            <li key={`${i}-${title}`}>
              {i + 1}. {title}
              {i < all.length - 1 && <span aria-hidden className="pl-2 text-muted">›</span>}
            </li>
          ))}
        </ol>
      </section>

      <div className="mt-8">
        <Stepper key={article.slug} steps={steps} />
      </div>

      {article.after && (
        <div className="card mt-8 border-green/30 bg-green-soft">
          <h2 className="text-lg font-bold text-navy">What happens next</h2>
          <p className="mt-1 leading-relaxed">{article.after}</p>
        </div>
      )}
      {article.tips && (
        <div className="card mt-5 bg-orange-soft">
          <h2 className="text-lg font-bold text-navy">Good to know</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed">
            {article.tips.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>
      )}
      {article.faqs && (
        <div className="mt-8">
          <h2 className="text-xl font-bold text-navy">Questions people ask</h2>
          <div className="mt-3 space-y-3">
            {article.faqs.map((f) => (
              <details key={f.q} className="card !p-4">
                <summary className="cursor-pointer font-semibold">{f.q}</summary>
                <p className="mt-2 leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      )}

      <p className="mt-8 text-sm text-muted">
        The pictures are from a sample school with made-up names. Your screen can look a little different, depending on your job and your school&apos;s settings. Did a step not match?{" "}
        <a href={`mailto:${SITE.email}?subject=${encodeURIComponent(`Help page: ${article.title}`)}`} className="font-medium text-blue underline">Tell us</a>.
      </p>

      <nav aria-label="More guides" className="mt-6 grid gap-3 border-t border-line pt-6 sm:grid-cols-2">
        {before ? (
          <Link href={`/${before.slug}`} prefetch={false} className="card !p-4 hover:border-blue">
            <span className="flex items-center gap-1 text-sm text-muted"><ArrowLeft className="size-4" aria-hidden /> Previous guide</span>
            <span className="font-semibold text-navy">{before.title}</span>
          </Link>
        ) : <span />}
        {next && (
          <Link href={`/${next.slug}`} prefetch={false} className="card !p-4 text-right hover:border-blue">
            <span className="flex items-center justify-end gap-1 text-sm text-muted">Next guide <ArrowRight className="size-4" aria-hidden /></span>
            <span className="font-semibold text-navy">{next.title}</span>
          </Link>
        )}
      </nav>
    </article>
  );
}
