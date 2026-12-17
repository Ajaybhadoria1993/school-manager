import type { Metadata } from "next";
import { checkedOn, searchTitle, shot } from "./help/meta.ts";
import type { Article } from "./help/types.ts";
import { SITE } from "./site.ts";

export const absolute = (path: string) => new URL(path, SITE.url).toString();

/** Title, description, canonical and share cards of one page. */
export function pageMeta(title: string, description: string, path: string, more: { markdown?: string } = {}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path, ...(more.markdown ? { types: { "text/markdown": more.markdown } } : {}) },
    openGraph: { title, description, url: path, siteName: SITE.name, locale: "en_IN", type: "article", images: [{ url: "/og.png", width: 1200, height: 630, alt: SITE.title }] },
    twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
  };
}

const ORGANIZATION = { "@id": `${SITE.main}/#organization` };

export const siteLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", ...ORGANIZATION, name: SITE.company, url: SITE.main, brand: { "@type": "Brand", name: SITE.product }, email: SITE.email, telephone: SITE.phone },
    { "@type": "WebSite", "@id": `${SITE.url}/#website`, url: SITE.url, name: SITE.name, description: SITE.description, inLanguage: "en-IN", publisher: ORGANIZATION },
  ],
};

export const breadcrumbLd = (trail: { name: string; path: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [{ name: "Help", path: "/" }, ...trail].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: absolute(c.path) })),
});

/** One guide: the article, its steps with their pictures, and its questions. */
export function guideLd(article: Article, section: string) {
  const url = absolute(`/${article.slug}`);
  const day = checkedOn(article.slug);
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "TechArticle", "@id": `${url}#article`, headline: searchTitle(article), description: article.summary, url, mainEntityOfPage: url, inLanguage: "en-IN", articleSection: section, image: absolute(shot(article.slug, 0)), ...(day ? { dateModified: day } : {}), author: ORGANIZATION, publisher: ORGANIZATION, about: { "@type": "SoftwareApplication", name: SITE.product, url: SITE.main, applicationCategory: "BusinessApplication", operatingSystem: "Web, Android" } },
      { "@type": "HowTo", "@id": `${url}#howto`, name: searchTitle(article), description: article.summary, step: article.steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, name: s.title, text: s.text, url: `${url}#step-${i + 1}`, image: absolute(shot(article.slug, i)) })) },
      ...(article.faqs ? [{ "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: article.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }] : []),
    ],
  };
}
