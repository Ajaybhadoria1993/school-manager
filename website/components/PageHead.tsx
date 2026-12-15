import type { ReactNode } from "react";
import { breadcrumbLd } from "@/lib/seo";
import { Art, type ArtName } from "./Art";
import { JsonLd } from "./JsonLd";
import Link from "next/link";

/** The top of every inner page: trail, heading, the direct answer, and the drawing that belongs to the heading. */
export function PageHead({ eyebrow, title, lead, art, trail, children }: { eyebrow: string; title: string; lead: string; art: ArtName; trail: { name: string; path: string }[]; children?: ReactNode }) {
  return (
    <section className="border-b border-line bg-canvas">
      <JsonLd data={breadcrumbLd(trail)} />
      <div className="wrap grid items-center gap-8 py-12 md:grid-cols-[1.4fr_1fr] md:py-16">
        <div>
          <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted">
            <Link href="/" prefetch={false} className="hover:text-blue">Home</Link>
            {trail.map((c, i) => (
              <span key={c.path}>
                {" / "}
                {i === trail.length - 1 ? <span aria-current="page">{c.name}</span> : <Link href={c.path} className="hover:text-blue">{c.name}</Link>}
              </span>
            ))}
          </nav>
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="mt-2 text-4xl font-bold text-navy sm:text-5xl">{title}</h1>
          <p className="lead mt-4">{lead}</p>
          {children}
        </div>
        <Art name={art} className="mx-auto w-full max-w-sm" />
      </div>
    </section>
  );
}
