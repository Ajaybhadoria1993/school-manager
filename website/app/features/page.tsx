import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Art } from "@/components/Art";
import { CtaBand } from "@/components/CtaBand";
import { PageHead } from "@/components/PageHead";
import { FEATURES, NOT_YET } from "@/lib/features";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("School ERP Features", "All EduCentrex features: admissions, attendance, fees, timetable, exams, report cards, transport, parent app and staff permissions.", "/features");

export default function Features() {
  return (
    <>
      <PageHead eyebrow="Features" title="Everything a school office does, in one place" lead="Eight areas of work that share one set of records. All of them are included in the same per-student price." art="school" trail={[{ name: "Features", path: "/features" }]} />
      <div className="wrap grid gap-6 py-14 md:grid-cols-2">
        {FEATURES.map((f) => (
          <section key={f.slug} className="card flex flex-col">
            <Art name={f.art} className="w-48" />
            <h2 className="mt-2 text-2xl font-bold text-navy">{f.nav}</h2>
            <p className="mt-2 text-muted">{f.answer}</p>
            <ul className="mt-4 space-y-2">
              {f.highlights.map((h) => (
                <li key={h} className="flex gap-2">
                  <Check className="mt-1 size-4 shrink-0 text-green" aria-hidden />
                  {h}
                </li>
              ))}
            </ul>
            <Link href={`/features/${f.slug}`} className="mt-auto inline-flex items-center gap-2 pt-5 font-semibold text-blue hover:underline">
              {f.title} <ArrowRight className="size-4 shrink-0" />
            </Link>
          </section>
        ))}
      </div>
      <p className="wrap text-center text-muted">Not built yet: {NOT_YET.join(" · ")}.</p>
      <CtaBand />
    </>
  );
}
