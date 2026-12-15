import Link from "next/link";
import { Check } from "lucide-react";
import { Art } from "@/components/Art";
import { FaqList } from "@/components/FaqList";
import { JsonLd } from "@/components/JsonLd";
import { PageHead } from "@/components/PageHead";
import { FAQ_GROUPS } from "@/lib/faq";
import { FEATURES } from "@/lib/features";
import { faqLd, pageMeta } from "@/lib/seo";
import { APP, SITE } from "@/lib/site";

export const metadata = pageMeta("Pricing — Per Student, All Modules Included", `EduCentrex is priced per active student per month with every module included. Launch offer: ${SITE.freeMonths} months free for new schools, for a limited time. A discount for paying yearly, no automatic debit.`, "/pricing");

const faqs = FAQ_GROUPS.find((g) => g.heading === "Price and payment")!.items;

const RULES = [
  { title: "Per student, per month", text: "The rate depends on how many active students your school has. Larger schools can get a lower rate." },
  { title: "Monthly or yearly", text: "Yearly is twelve months less a discount. Switching never cuts short a plan you have already paid for." },
  { title: "One school, one bill", text: "All boards, mediums and branches of your school are counted together." },
  { title: "No automatic debit", text: "You pay when you choose to. Paying early loses nothing: the new period starts after the current one." },
];

export default function Pricing() {
  return (
    <>
      <JsonLd data={faqLd(faqs)} />
      <PageHead eyebrow="Pricing" title="One price per student. Every module included." lead={`Launch offer, for a limited time: a new school starts with ${SITE.freeMonths} months free from the day it is approved. After that you pay per active student, monthly or yearly.`} art="fees" trail={[{ name: "Pricing", path: "/pricing" }]} />

      <section className="wrap grid gap-8 py-14 lg:grid-cols-[1.1fr_1fr]">
        <div className="rounded-3xl border-2 border-blue p-8">
          <p className="eyebrow">EduCentrex plan</p>
          <h2 className="mt-2 text-3xl font-bold text-navy">All features, per student</h2>
          <p className="lead mt-2">Write to us with your student count and we will tell you your rate. Inside your account you see the exact monthly and yearly amount before paying.</p>
          <ul className="mt-6 grid gap-2.5 sm:grid-cols-2">
            {[...FEATURES.map((f) => f.nav), "Android apps", "Excel upload and export"].map((n) => (
              <li key={n} className="flex gap-2">
                <Check className="mt-1 size-4 shrink-0 text-green" aria-hidden />
                {n}
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={APP.register} className="btn btn-primary">Start free</a>
            <Link href="/contact" className="btn btn-ghost">Ask for your rate</Link>
          </div>
        </div>
        <div className="rounded-3xl bg-green-soft p-6">
          <Art name="gift" tag={{ title: `+${SITE.freeMonths} months`, sub: "launch offer" }} className="mx-auto w-full max-w-md" />
          <p className="mt-2 text-center text-muted">A limited-time launch offer: it can change or end for schools that register later. Your account always shows the date your free period ends.</p>
        </div>
      </section>

      <section className="bg-canvas py-14">
        <div className="wrap">
          <h2 className="h2 text-center">How billing works</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {RULES.map((r) => (
              <div key={r.title} className="card">
                <h3 className="text-lg font-semibold">{r.title}</h3>
                <p className="mt-1 text-muted">{r.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="wrap max-w-3xl py-14">
        <h2 className="h2 mb-6 text-center">Questions about price</h2>
        <FaqList items={faqs} />
        <p className="mt-4 text-center text-sm text-muted">
          See also <Link href="/refund-policy" className="font-medium text-blue underline">Cancellation &amp; Refunds</Link>.
        </p>
      </section>
    </>
  );
}
