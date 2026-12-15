import type { Faq } from "@/lib/faq";

/** Native <details>: opens without JavaScript and its text is in the page for search engines. */
export function FaqList({ items }: { items: Faq[] }) {
  return (
    <div className="divide-y divide-line rounded-2xl border border-line bg-white">
      {items.map((f) => (
        <details key={f.q} className="group px-6 py-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink">
            <h3 className="text-base sm:text-lg">{f.q}</h3>
            <span aria-hidden className="text-2xl leading-none text-blue transition group-open:rotate-45">+</span>
          </summary>
          <p className="mt-2 leading-relaxed text-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
