import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Analytics } from "@/components/Analytics";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { organizationLd, pageMeta } from "@/lib/seo";
import { SITE } from "@/lib/site";

const home = pageMeta(SITE.title, SITE.description, "/");

export const metadata: Metadata = {
  ...home,
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: `%s | ${SITE.name}` },
  applicationName: SITE.name,
  authors: [{ name: SITE.company.name, url: SITE.company.url }],
  publisher: SITE.company.name,
  keywords: ["school management software", "school ERP India", "fee management software for schools", "school attendance app", "parent app for schools", "school bus tracking", "report card software", "timetable software", "EduCentrex"],
  // Each page names its own canonical address; the default must not make them all the home page.
  alternates: undefined,
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
};

export const viewport: Viewport = { themeColor: "#033083" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <JsonLd data={organizationLd} />
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
          Skip to content
        </a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <Analytics />
      </body>
    </html>
  );
}
