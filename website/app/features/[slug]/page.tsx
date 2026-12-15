import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { CtaBand } from "@/components/CtaBand";
import { FaqList } from "@/components/FaqList";
import { JsonLd } from "@/components/JsonLd";
import { PageHead } from "@/components/PageHead";
import { Shot } from "@/components/Shot";
import { FEATURES, featureBySlug } from "@/lib/features";
import { faqLd, pageMeta } from "@/lib/seo";
import { APP } from "@/lib/site";

export const dynamicParams = false;
export const generateStaticParams = () => FEATURES.map((f) => ({ slug: f.slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const f = featureBySlug((await params).slug);
  return f ? pageMeta(f.seoTitle, f.answer, `/features/${f.slug}`) : {};
}

export default async function FeaturePage({ params }: Props) {
  const f = featureBySlug((await params).slug);
  if (!f) notFound();
  return (
    <>
      <JsonLd data={faqLd(f.faqs)} />
      <PageHead eyebrow={f.nav} title={f.title} lead={f.answer} art={f.art} trail={[{ name: "Features", path: "/features" }, { name: f.nav, path: `/features/${f.slug}` }]}>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={APP.register} className="btn btn-primary">Register your school</a>
          <Link href="/contact" className="btn btn-ghost">Ask for a demo</Link>
        </div>
      </PageHead>

      <section className="wrap py-14">
        <div className="grid gap-6 md:grid-cols-3">
          {f.groups.map((g) => (
            <div key={g.heading} className="card">
              <h2 className="text-xl font-bold text-navy">{g.heading}</h2>
              <ul className="mt-4 space-y-2.5">
                {g.points.map((p) => (
                  <li key={p} className="flex gap-3">
                    <Check className="mt-1 size-4 shrink-0 text-green" aria-hidden />
                    <span className="text-muted">{p}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {f.shots.length > 0 && (
        <section className="bg-canvas py-14">
          <div className="wrap max-w-5xl space-y-12">
            <h2 className="h2 text-center">See it in the software</h2>
            {f.shots.map((s) => (
              <Shot key={s.src} shot={s} />
            ))}
          </div>
        </section>
      )}

      <section className="wrap max-w-3xl py-14">
        <h2 className="h2 mb-6 text-center">Common questions about {f.nav.toLowerCase()}</h2>
        <FaqList items={f.faqs} />
      </section>
      <CtaBand />
    </>
  );
}
