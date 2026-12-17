import Script from "next/script";
import { GA_ID } from "@/lib/site.ts";

/**
 * Google Analytics 4, only when an id is set at build time. The website and the help guide use the same id, so a visitor who
 * goes from one to the other is one visit (both are on educentrex.in). The signed-in app has no analytics.
 */
export function Analytics() {
  if (!GA_ID) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
      <Script id="ga" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${GA_ID}');`}</Script>
    </>
  );
}
