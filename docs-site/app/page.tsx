import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { ARTICLES, CATEGORIES } from "@/lib/help/index.ts";
import { absolute, pageMeta } from "@/lib/seo.ts";
import { SITE } from "@/lib/site.ts";

export const metadata: Metadata = { ...pageMeta(SITE.title, SITE.description, "/", { markdown: "/llms.txt" }), title: { absolute: SITE.title } };

const listLd = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: SITE.title,
  url: SITE.url,
  description: SITE.description,
  mainEntity: { "@type": "ItemList", itemListElement: ARTICLES.map((a, i) => ({ "@type": "ListItem", position: i + 1, name: a.title, url: absolute(`/${a.slug}`) })) },
};

export default function Home() {
  return (
    <>
      <JsonLd data={listLd} />
      <p className="eyebrow">EduCentrex help guide</p>
      <h1 className="mt-2 text-3xl font-bold text-navy sm:text-4xl">How can we help you?</h1>
      <p className="lead mt-3 max-w-2xl">
        {ARTICLES.length} simple guides for EduCentrex school management software. Every step has a picture that shows where to click. Type a word in the search box, or pick a topic below.
      </p>

      <div className="mt-8 grid gap-5 xl:grid-cols-2">
        {CATEGORIES.map((category) => (
          <section key={category.id} id={category.id} className="card scroll-mt-24">
            <h2 className="text-xl font-bold text-navy">{category.title}</h2>
            <p className="mt-1 text-sm text-muted">{category.blurb}</p>
            <ul className="mt-4 space-y-1">
              {ARTICLES.filter((a) => a.category === category.id).map((a) => (
                <li key={a.slug}>
                  <Link href={`/${a.slug}`} prefetch={false} className="block rounded-lg px-2 py-1.5 font-medium text-ink hover:bg-blue-soft hover:text-blue">
                    {a.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="card mt-8 bg-canvas">
        <h2 className="text-lg font-bold text-navy">Still stuck?</h2>
        <p className="mt-1 text-muted">
          Write to <a href={`mailto:${SITE.email}`} className="font-medium text-blue underline">{SITE.email}</a> or call{" "}
          <a href={`tel:${SITE.phone.replace(/\s/g, "")}`} className="font-medium text-blue underline">{SITE.phone}</a>. Tell us your school&apos;s name and the page you were on.
        </p>
      </div>
    </>
  );
}
