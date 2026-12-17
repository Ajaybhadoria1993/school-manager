import type { ReactNode } from "react";
import { SITE } from "@/lib/site";
import { PageHead } from "./PageHead";
import type { ArtName } from "./Art";

/** A policy page: heading, the date of its words, a list of its parts, then the text. */
export function LegalPage({ title, lead, path, art, updated, sections }: { updated?: string; title: string; lead: string; path: string; art: ArtName; sections: { id: string; heading: string; body: ReactNode }[] }) {
  return (
    <>
      <PageHead eyebrow={`Last updated ${updated ?? SITE.policiesUpdated}`} title={title} lead={lead} art={art} trail={[{ name: title, path }]} />
      <div className="wrap grid gap-10 py-12 lg:grid-cols-[240px_1fr]">
        <nav aria-label="On this page" className="h-fit lg:sticky lg:top-24">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted">On this page</h2>
          <ol className="space-y-1.5 text-sm">
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-muted hover:text-blue">{s.heading}</a>
              </li>
            ))}
          </ol>
        </nav>
        <article className="prose-page max-w-3xl">
          {sections.map((s, i) => (
            <section key={s.id}>
              <h2 id={s.id}>{`${i + 1}. ${s.heading}`}</h2>
              {s.body}
            </section>
          ))}
        </article>
      </div>
    </>
  );
}
