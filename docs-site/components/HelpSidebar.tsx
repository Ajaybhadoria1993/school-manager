"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, List, Search, X } from "lucide-react";

export type IndexEntry = { slug: string; category: string; title: string; summary: string; words: string; steps: string[] };
export type IndexCategory = { id: string; title: string };

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Small words that say nothing about which page is wanted. */
const SKIP = new Set(["how", "to", "do", "i", "a", "an", "the", "of", "in", "my", "is", "can", "kaise", "kare", "karen", "ka", "ki", "ke", "me", "mein"]);

/** Every word typed must be found; a word in the title counts most. */
function find(entries: IndexEntry[], query: string) {
  const all = clean(query).split(" ").filter(Boolean);
  const words = all.filter((w) => !SKIP.has(w));
  const wanted = words.length ? words : all;
  if (!wanted.length) return [];
  return entries
    .map((entry) => {
      const places: [string, number][] = [[entry.title, 8], [entry.words, 5], [entry.summary, 3], [entry.steps.join(" "), 1]];
      let score = 0;
      for (const word of wanted) {
        const best = places.find(([text]) => clean(text).includes(word));
        if (!best) return null;
        score += best[1];
      }
      const line = entry.steps.find((s) => wanted.some((w) => clean(s).includes(w)));
      return { entry, score, line: wanted.some((w) => clean(entry.title).includes(w)) ? entry.summary : (line ?? entry.summary) };
    })
    .filter((r) => r !== null)
    .sort((a, b) => b.score - a.score);
}

export function HelpSidebar({ entries, categories }: { entries: IndexEntry[]; categories: IndexCategory[] }) {
  const path = usePathname().replace(/\/$/, "");
  const current = entries.find((e) => path === `/${e.slug}`);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);
  const box = useRef<HTMLInputElement>(null);
  const results = useMemo(() => find(entries, query), [entries, query]);

  useEffect(() => {
    setOpen(false);
    setQuery("");
  }, [path]);

  // What people search for (and do not find) shows which guide is missing. Sent only when analytics is on.
  useEffect(() => {
    if (query.trim().length < 3) return;
    const wait = setTimeout(() => window.gtag?.("event", "search", { search_term: query.trim().slice(0, 60), results: results.length }), 1200);
    return () => clearTimeout(wait);
  }, [query, results.length]);

  // "/" goes to the search box from anywhere on a help page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => box.current?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggle = (id: string) => setClosed((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  return (
    <aside className="lg:sticky lg:top-17 lg:h-[calc(100dvh-4.25rem)] lg:overflow-y-auto lg:border-r lg:border-line">
      <div className="sticky top-0 z-10 space-y-2 bg-white py-4 lg:pr-4">
        <label className="relative block">
          <span className="sr-only">Search the help pages</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input ref={box} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: fees, attendance…" className="w-full rounded-xl border border-line bg-canvas py-2.5 pl-9 pr-9 text-[15px] focus:border-blue focus:bg-white [&::-webkit-search-cancel-button]:hidden" />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear the search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink">
              <X className="size-4" />
            </button>
          )}
        </label>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="help-index" className="btn btn-ghost w-full !py-2 lg:hidden">
          <List className="size-4" aria-hidden /> {open ? "Close the list" : "All topics"}
        </button>
      </div>

      {query ? (
        <div className="pb-6 lg:pr-4" aria-live="polite">
          <p className="px-2 pb-2 text-sm text-muted">
            {results.length ? `${results.length} found` : "Nothing found. Try a shorter word, like “fee” or “leave”."}
          </p>
          <ul className="space-y-1">
            {results.slice(0, 12).map(({ entry, line }) => (
              <li key={entry.slug}>
                <Link href={`/${entry.slug}`} prefetch={false} onClick={() => setQuery("")} className="block rounded-lg border border-line px-3 py-2 hover:border-blue hover:bg-blue-soft">
                  <span className="block text-[15px] font-semibold text-navy">{entry.title}</span>
                  <span className="line-clamp-2 text-sm text-muted">{line}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <nav id="help-index" aria-label="Help topics" className={`${open ? "block" : "hidden"} pb-8 lg:block lg:pr-4`}>
          <Link href="/" prefetch={false} className={`mb-2 block rounded-lg px-3 py-2 text-[15px] font-semibold ${path === "" ? "bg-blue-soft text-blue" : "text-navy hover:bg-canvas"}`}>
            Help home
          </Link>
          {categories.map((category) => {
            const shown = !closed.includes(category.id);
            return (
              <div key={category.id} className="mb-1">
                <button type="button" onClick={() => toggle(category.id)} aria-expanded={shown} className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-muted hover:bg-canvas">
                  {category.title}
                  <ChevronDown className={`size-4 shrink-0 transition ${shown ? "" : "-rotate-90"}`} aria-hidden />
                </button>
                {shown && (
                  <ul className="mb-2 border-l border-line pl-2">
                    {entries.filter((e) => e.category === category.id).map((e) => (
                      <li key={e.slug}>
                        <Link href={`/${e.slug}`} prefetch={false} aria-current={current?.slug === e.slug ? "page" : undefined} className="block rounded-lg px-3 py-1.5 text-[15px] text-ink hover:bg-canvas aria-[current=page]:bg-blue-soft aria-[current=page]:font-semibold aria-[current=page]:text-blue">
                          {e.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>
      )}
    </aside>
  );
}
