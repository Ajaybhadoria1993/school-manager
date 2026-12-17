"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";

export type ShownStep = { title: string; text: string; image: string; small: string };

/** The steps one at a time, with their pictures. Every step is in the page, so search engines and printing get all of them. */
export function Stepper({ steps }: { steps: ShownStep[] }) {
  const [at, setAt] = useState(0);
  const [all, setAll] = useState(false);
  const [big, setBig] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const last = steps.length - 1;

  const go = (next: number) => {
    setAt(Math.min(last, Math.max(0, next)));
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current?.scrollIntoView({ block: "start" });
  };

  // A link to one step (…#step-3) opens that step.
  useEffect(() => {
    const open = () => {
      const n = Number(window.location.hash.match(/^#step-(\d+)$/)?.[1]);
      if (n >= 1 && n <= steps.length) setAt(n - 1);
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [steps.length]);

  useEffect(() => {
    if (big === null) dialog.current?.close();
    else dialog.current?.showModal();
  }, [big]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (all || e.target instanceof HTMLInputElement || big !== null) return;
      if (e.key === "ArrowRight") setAt((n) => Math.min(last, n + 1));
      if (e.key === "ArrowLeft") setAt((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [all, big, last]);

  return (
    <div ref={top} className="scroll-mt-24">
      <noscript>
        <style>{".help-step[hidden]{display:block!important}"}</style>
      </noscript>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-muted">{all ? `All ${steps.length} steps` : `Step ${at + 1} of ${steps.length}`}</p>
        <button type="button" onClick={() => setAll(!all)} className="text-sm font-semibold text-blue hover:underline">
          {all ? "Show one step at a time" : "Show all steps together"}
        </button>
      </div>

      {!all && (
        <ol className="mt-3 flex gap-1.5" aria-label="Steps">
          {steps.map((step, i) => (
            <li key={i} className="flex-1">
              <button type="button" onClick={() => go(i)} aria-label={`Step ${i + 1}: ${step.title}`} aria-current={i === at ? "step" : undefined} title={step.title} className="block w-full py-2">
                <span className={`block h-2 rounded-full transition ${i === at ? "bg-orange" : i < at ? "bg-blue" : "bg-line"}`} />
              </button>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-3 space-y-10">
        {steps.map((step, i) => (
          <section key={i} id={`step-${i + 1}`} hidden={!all && i !== at} className="help-step scroll-mt-24">
            <div className="flex gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-orange text-base font-bold text-white">{i + 1}</span>
              <div>
                <h2 className="text-xl font-bold text-navy">{step.title}</h2>
                <p className="mt-1 text-[17px] leading-relaxed text-ink">{step.text}</p>
              </div>
            </div>
            <button type="button" onClick={() => setBig(i)} className="mt-4 block w-full overflow-hidden rounded-2xl border border-line bg-canvas shadow-lg shadow-navy/10" aria-label={`Make the picture of step ${i + 1} bigger`}>
              {/* The first picture is what the page is for: it loads at once. A phone gets the small file. */}
              <img src={step.image} srcSet={`${step.small} 820w, ${step.image} 1366w`} sizes="(max-width: 1023px) 100vw, 56rem" alt={`Step ${i + 1}: ${step.title}. ${step.text}`} width={1366} height={800} loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} decoding="async" className="h-auto w-full" />
            </button>
            {/* Below the picture, not on it: the screen's own buttons are often in its corner. */}
            <p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-muted">
              <ZoomIn className="size-4" aria-hidden /> Click the picture to make it bigger
            </p>
          </section>
        ))}
      </div>

      {!all && (
        <div className="mt-5 flex items-center justify-between gap-3">
          <button type="button" onClick={() => go(at - 1)} disabled={at === 0} className="btn btn-ghost !py-2.5 disabled:cursor-not-allowed disabled:opacity-40">
            <ChevronLeft className="size-4" aria-hidden /> Back
          </button>
          {at === last ? (
            <button type="button" onClick={() => go(0)} className="btn btn-ghost !py-2.5">
              Start again
            </button>
          ) : (
            <button type="button" onClick={() => go(at + 1)} className="btn btn-primary !py-2.5">
              Next step <ChevronRight className="size-4" aria-hidden />
            </button>
          )}
        </div>
      )}

      <dialog ref={dialog} onClose={() => setBig(null)} onClick={() => setBig(null)} className="help-zoom">
        {big !== null && (
          <>
            <button type="button" className="fixed right-4 top-4 grid size-11 place-items-center rounded-full bg-white text-navy shadow-xl" aria-label="Close the picture">
              <X className="size-5" />
            </button>
            <img src={steps[big].image} alt={steps[big].title} width={1366} height={800} />
          </>
        )}
      </dialog>
    </div>
  );
}
