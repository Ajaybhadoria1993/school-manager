import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ListSheet } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { downloadPagesAsPdf } from "../../utils/downloadPdf";
import { cutPages, linesOf, type SheetLine } from "../../utils/sheetPages";
import { todayInIndia } from "../../utils/students";
import { PrintPortal } from "../documents/PrintPortal";
import { ListPage, PaperHead, PaperNotes, PaperTable } from "./ListPaper";
import { FOOT, PAPER_EDGE, SIZES, paperSize } from "./paper";

interface Cut {
  size: number;
  widths?: number[];
  /** The lines of each page; the last can be empty (only the notes are on it). */
  pages: SheetLine[][];
}

const tall = (root: Element, part: string) => (root.querySelector(`[data-part="${part}"]`) as HTMLElement | null)?.getBoundingClientRect().height ?? 0;

/** Reads the whole list as the browser drew it and cuts it into pages; null when it is too wide for the paper at this size of letters. */
function measure(root: HTMLElement, sheet: ListSheet, size: number): Cut | null {
  const paper = paperSize(sheet.wide);
  const room = paper.width - 2 * PAPER_EDGE;
  const table = root.querySelector("table")!;
  if (table.getBoundingClientRect().width > room + 1 && size < SIZES.length - 1) return null;
  const widths = [...table.querySelectorAll("thead th")].map((th) => th.getBoundingClientRect().width);
  const heights = [...table.querySelectorAll('[data-part="line"]')].map((row) => row.getBoundingClientRect().height);
  // A little is kept free: a line's height is rounded differently on the page than here.
  const next = paper.height - 2 * PAPER_EDGE - FOOT - tall(root, "columns") - 8;
  const head = tall(root, "head");
  const first = next - (head > 0 ? head + 12 : 0);
  const pages = cutPages(linesOf(sheet), heights, first, next);
  const used = pages.length === 1 ? first : next;
  const last = pages[pages.length - 1].length;
  const notes = tall(root, "notes");
  // The notes go under the last rows, or on a page of their own when there is no room left.
  if (notes > 0 && heights.slice(heights.length - last).reduce((a, b) => a + b, 0) + notes > used) pages.push([]);
  return { size, widths: widths.some((w) => w > 0) ? widths : undefined, pages };
}

/**
 * Prints lists, or saves them as a PDF, on A4 pages (2027-01-02, the owner: "sab ek jaise design mein"). It draws each list once out of sight, as long
 * as it is, cuts it into pages by what the browser drew (the columns' names on every page, the letters smaller when the columns are too wide), and
 * gives the same pages to the printer or to the PDF. Rendered only after Print or Download PDF is pressed; `onDone` takes it away.
 */
export function ListPrinter({ sheets, school, as, fileName, onDone, onError }: { sheets: ListSheet[]; school: string; as: "print" | "pdf"; fileName: string; onDone: () => void; onError: () => void }) {
  const whole = useRef<HTMLDivElement>(null);
  const paged = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<number[]>(() => sheets.map((s) => (s.small ? 1 : 0)));
  const [cuts, setCuts] = useState<Cut[] | null>(null);
  const wide = sheets[0].wide;

  useEffect(() => {
    if (cuts) return;
    // After this render is laid out: the sizes are read from what is there.
    const timer = window.setTimeout(() => {
      const found = [...whole.current!.children].map((root, i) => measure(root as HTMLElement, sheets[i], sizes[i]));
      if (found.every((c) => c !== null)) setCuts(found);
      else setSizes(sizes.map((size, i) => (found[i] ? size : size + 1)));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [cuts, sheets, sizes]);

  const pages = useMemo(() => {
    if (!cuts) return null;
    const total = cuts.reduce((n, c) => n + c.pages.length, 0);
    const day = formatDay(todayInIndia());
    const before = cuts.map((_, i) => cuts.slice(0, i).reduce((n, c) => n + c.pages.length, 0));
    return cuts.flatMap((cut, i) =>
      cut.pages.map((lines, at) => (
        <ListPage
          key={`${i}:${at}`}
          sheet={sheets[i]}
          school={school}
          lines={lines}
          size={cut.size}
          widths={cut.widths}
          first={at === 0}
          last={at === cut.pages.length - 1}
          foot={[[sheets[i].title, at > 0 ? sheets[i].lines?.[0] : null, `Printed on ${day}`].filter(Boolean).join(" · "), `Page ${before[i] + at + 1} of ${total}`]}
        />
      ))
    );
  }, [cuts, sheets, school]);

  useEffect(() => {
    if (!pages || as !== "pdf") return;
    const timer = window.setTimeout(() => {
      void downloadPagesAsPdf([...paged.current!.children] as HTMLElement[], fileName, wide).catch(onError).finally(onDone);
    }, 50);
    return () => window.clearTimeout(timer);
  }, [pages, as, fileName, wide, onDone, onError]);

  if (pages && as === "print") {
    return (
      <PrintPortal onDone={onDone}>
        {/* The edge is inside each page. */}
        <style>{`@page { size: A4 ${wide ? "landscape" : "portrait"}; margin: 0; }`}</style>
        {pages}
      </PrintPortal>
    );
  }
  return createPortal(
    <div aria-hidden style={{ position: "fixed", top: 0, left: -20000 }}>
      {pages ? (
        <div ref={paged}>{pages}</div>
      ) : (
        <div ref={whole}>
          {sheets.map((sheet, i) => (
            <div key={i} style={{ width: paperSize(sheet.wide).width - 2 * PAPER_EDGE, fontFamily: "sans-serif" }}>
              <PaperHead school={school} sheet={sheet} />
              <PaperTable sheet={sheet} lines={linesOf(sheet)} size={sizes[i]} />
              {sheet.notes && sheet.notes.length > 0 && <PaperNotes notes={sheet.notes} />}
            </div>
          ))}
        </div>
      )}
    </div>,
    document.body
  );
}
