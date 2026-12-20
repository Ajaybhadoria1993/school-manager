import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { MARKSHEET_LAYOUTS } from "../../../constants/marksheet";
import type { MarksheetLayout } from "../../../types";
import { cn } from "../../../utils/helpers";

/** The designs as small pictures of the school's own paper (`paper`), each in its theme colour; the chosen one is ticked. */
export function LayoutCards({ value, color, onPick, paper }: { value: MarksheetLayout; color: string; onPick: (layout: MarksheetLayout, color: string) => void; paper: (layout: MarksheetLayout, color: string) => ReactNode }) {
  return (
    <div role="group" aria-label="Layout" className="grid grid-cols-2 gap-2">
      {MARKSHEET_LAYOUTS.map((layout) => {
        const chosen = layout.value === value;
        return (
          <div key={layout.value} className={cn("relative rounded-xl border-2 p-1 text-center", chosen ? "ring-2 ring-primary" : "")}>
            {/* 88 of the paper's 794 px. */}
            <div aria-hidden className="pointer-events-none mx-auto h-[124px] w-[88px] overflow-hidden rounded border border-border text-left">
              <div className="w-[794px] origin-top-left scale-[0.1108]">{paper(layout.value, chosen ? color : layout.color)}</div>
            </div>
            <p className="mt-1 text-xs font-semibold text-foreground">{layout.label}</p>
            {chosen && (
              <span className="absolute right-1 top-1 rounded-full bg-primary p-0.5 text-white" aria-hidden>
                <Check className="size-3" />
              </span>
            )}
            <button
              type="button"
              aria-label={layout.label}
              aria-pressed={chosen}
              // The one already chosen keeps the colour the school gave it.
              onClick={() => !chosen && onPick(layout.value, layout.color)}
              className="absolute inset-0 cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/40"
            />
          </div>
        );
      })}
    </div>
  );
}
