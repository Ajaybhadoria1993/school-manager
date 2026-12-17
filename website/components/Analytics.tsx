import Script from "next/script";
import { GA_ID } from "@/lib/site";

/**
 * Google Analytics 4, only when an id is set at build time. The help guide (docs-site/) uses the same id, so a visitor who goes
 * from one to the other is one visit. The app's Sign in and Register pages carry no analytics, so the click on them is counted
 * here. The signed-in app has none.
 */
export function Analytics() {
  if (!GA_ID) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
      <Script id="ga" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${GA_ID}');
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a)return;var h=a.getAttribute('href');if(h==='/signup')gtag('event','register_click');if(h==='/login')gtag('event','sign_in_click')});`}</Script>
    </>
  );
}
