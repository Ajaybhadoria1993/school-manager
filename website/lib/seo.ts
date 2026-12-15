import type { Metadata } from "next";
import { SITE } from "./site";
import type { Faq } from "./faq";

/** Title, description, canonical and share cards of one page. */
export function pageMeta(title: string, description: string, path: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: SITE.name, locale: "en_IN", type: "website", images: [{ url: "/og.png", width: 1200, height: 630, alt: SITE.title }] },
    twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
  };
}

export const absolute = (path: string) => new URL(path, SITE.url).toString();

export const organizationLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE.url}/#organization`,
      name: SITE.company.name,
      url: SITE.company.url,
      logo: absolute("/site-brand/logo-mark.svg"),
      brand: { "@type": "Brand", name: SITE.name },
      email: SITE.email.contact,
      telephone: SITE.phones[0],
      address: { "@type": "PostalAddress", streetAddress: SITE.company.street, addressLocality: SITE.company.city, addressRegion: SITE.company.state, postalCode: SITE.company.pincode, addressCountry: "IN" },
      contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", email: SITE.email.support, telephone: SITE.phones[0], areaServed: "IN", availableLanguage: ["en", "hi"] }],
    },
    { "@type": "WebSite", "@id": `${SITE.url}/#website`, url: SITE.url, name: SITE.name, inLanguage: "en-IN", publisher: { "@id": `${SITE.url}/#organization` } },
  ],
};

export const softwareLd = (features: string[]) => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE.name,
  applicationCategory: "BusinessApplication",
  applicationSubCategory: "School Management Software",
  operatingSystem: "Web, Android",
  url: SITE.url,
  description: SITE.description,
  image: absolute("/og.png"),
  screenshot: absolute("/screens/dashboard.webp"),
  featureList: features,
  audience: { "@type": "EducationalAudience", educationalRole: "school administrator" },
  publisher: { "@id": `${SITE.url}/#organization` },
});

export const faqLd = (items: Faq[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
});

export const breadcrumbLd = (trail: { name: string; path: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [{ name: "Home", path: "/" }, ...trail].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: absolute(c.path) })),
});
