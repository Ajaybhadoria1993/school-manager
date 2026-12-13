import type { ReactNode } from "react";
import { cn } from "../../../utils/helpers";

/** The frame of one figure on a teacher's home; a card that is a link lifts a little. */
export const STAT_FRAME = "flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-4 shadow-card";
export const STAT_LINK = "transition-all hover:-translate-y-0.5 hover:border-primary/40! hover:shadow-raised focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
export const STAT_VALUE = "mt-3 block text-[26px] font-bold leading-tight text-foreground xl:text-[30px]";

/** A tinted icon and what the card counts, on one line. */
export function StatHead({ icon, iconClass, label }: { icon: ReactNode; iconClass: string; label: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", iconClass)}>
        {icon}
      </span>
      <span className="min-w-0 text-body-label">{label}</span>
    </div>
  );
}

/** The thin bar under a figure: one piece for each part, as wide as its share. */
export function Segments({ parts, className }: { parts: { size: number; tone: string }[]; className?: string }) {
  return (
    <span aria-hidden className={cn("flex h-1.5 w-full gap-1", className)}>
      {parts.map((p, i) => (p.size > 0 ? <span key={i} style={{ flexGrow: p.size }} className={cn("basis-0 rounded-full", p.tone)} /> : null))}
    </span>
  );
}
