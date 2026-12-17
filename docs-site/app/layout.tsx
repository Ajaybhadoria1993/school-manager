import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Analytics } from "@/components/Analytics";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { HelpSidebar } from "@/components/HelpSidebar";
import { JsonLd } from "@/components/JsonLd";
import { ARTICLES, CATEGORIES } from "@/lib/help/index.ts";
import { pageMeta, siteLd } from "@/lib/seo.ts";
import { SITE } from "@/lib/site.ts";

export const metadata: Metadata = {
  ...pageMeta(SITE.title, SITE.description, "/"),
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: `%s | ${SITE.name}` },
  applicationName: SITE.name,
  authors: [{ name: SITE.company, url: SITE.main }],
  publisher: SITE.company,
  // Each page names its own canonical address.
  alternates: undefined,
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
};

export const viewport: Viewport = { themeColor: "#033083" };

export default function RootLayout({ children }: { children: ReactNode }) {
  const entries = ARTICLES.map((a) => ({ slug: a.slug, category: a.category, title: a.title, summary: a.summary, words: `${a.words} ${a.who}`, steps: a.steps.map((s) => `${s.title}. ${s.text}`) }));
  return (
    <html lang="en-IN">
      <body>
        <JsonLd data={siteLd} />
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
          Skip to content
        </a>
        <Header />
        <div className="wrap !max-w-7xl lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10">
          <HelpSidebar entries={entries} categories={CATEGORIES.map(({ id, title }) => ({ id, title }))} />
          <main id="main" className="min-w-0 py-6 lg:py-8">
            {children}
          </main>
        </div>
        <Footer />
        <Analytics />
      </body>
    </html>
  );
}
