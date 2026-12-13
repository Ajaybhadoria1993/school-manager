import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../utils/helpers";
import { chipsThatFit } from "../../utils/fitChips";

export const CHIP = "inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold";
/** A chip's padding and border on both sides, and the space between two (px-3, gap-2). */
const AROUND = 26;
const GAP = 8;
/** Where the screen cannot be measured (no layout): this many. */
const UNMEASURED = 4;

export interface Chip {
  key: string;
  text: string;
  /** The whole of it, on hover. */
  title: string;
}

/** The width of each chip's words as this line draws them; null where the browser cannot say. */
function widthsIn(line: HTMLElement, texts: string[]): number[] | null {
  const pen = document.createElement("canvas").getContext?.("2d");
  if (!pen) return null;
  const font = getComputedStyle(line).fontFamily;
  pen.font = `600 12px ${font}`;
  return texts.map((text) => Math.ceil(pen.measureText(text).width) + AROUND);
}

/**
 * Chips in exactly one line: as many as fit the width it is given, then "+N more" (the rest on hover). It never asks for width of its own
 * (`w-0 min-w-full`), so a long line cannot push a table's columns apart.
 */
export function ChipLine({ chips, label }: { chips: Chip[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(UNMEASURED);
  const texts = chips.map((c) => c.text).join("\n");

  useLayoutEffect(() => {
    const line = box.current;
    if (!line) return;
    const measure = () => {
      const words = texts.split("\n");
      const widths = line.clientWidth > 0 ? widthsIn(line, words) : null;
      const more = widthsIn(line, [`+${words.length} more`])?.[0] ?? 0;
      setCount(widths ? chipsThatFit(widths, line.clientWidth, GAP, more) : UNMEASURED);
    };
    measure();
    // The web font arriving changes every width.
    void document.fonts?.ready.then(measure);
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(line);
    return () => watch.disconnect();
  }, [texts]);

  const rest = chips.slice(count);
  return (
    <div ref={box} className="w-0 min-w-full">
      <ul aria-label={label} className="flex items-center gap-2 overflow-hidden">
        {chips.slice(0, count).map((c, i) => (
          // Only a lone chip on a very narrow screen is ever cut short.
          <li key={c.key} title={c.title} className={cn(CHIP, "bg-primary-soft text-primary-deep", i === 0 && "min-w-0 shrink")}>
            <span className="truncate">{c.text}</span>
          </li>
        ))}
        {rest.length > 0 && (
          <li title={rest.map((c) => c.title).join(", ")} className={cn(CHIP, "border border-border bg-surface text-primary")}>
            +{rest.length} more
          </li>
        )}
      </ul>
    </div>
  );
}
