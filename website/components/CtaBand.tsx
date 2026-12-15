import Link from "next/link";
import { APP, SITE } from "@/lib/site";
import { Art } from "./Art";

export function CtaBand() {
  return (
    <section className="wrap py-16">
      <div className="grid items-center gap-8 overflow-hidden rounded-3xl bg-green-soft px-6 py-10 sm:px-12 md:grid-cols-[1.3fr_1fr]">
        <div>
          <p className="eyebrow !text-green">Start free</p>
          <h2 className="h2 mt-2">Run this session on EduCentrex: {SITE.freeMonths} months free, as a launch offer</h2>
          <p className="lead mt-3">Register with your school name and email. Once we approve your school, the free period starts by itself. No card needed. The offer is for a limited time.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href={APP.register} className="btn btn-primary">Register your school</a>
            <Link href="/contact" className="btn btn-ghost">Ask for a demo</Link>
          </div>
        </div>
        <Art name="gift" tag={{ title: `+${SITE.freeMonths} months`, sub: "launch offer" }} className="mx-auto w-full max-w-sm" />
      </div>
    </section>
  );
}
