import { useState } from "react";
import { ChevronDown, LayoutGrid } from "lucide-react";
import type { Promotion } from "../../../types";
import { plural } from "../../../utils/academics";
import { cn } from "../../../utils/helpers";
import { nextClasses, type NextClass } from "../../../utils/promotion";
import { quietButtonClass } from "../../ui/Button";
import { SectionsDialog } from "./SectionsDialog";

/** "38 of 40", "41 of 40" (the seats grow), "12" where no seats are set. */
const fill = (students: number, seats: number | null) => (seats === null ? String(students) : `${students} of ${seats}`);

/**
 * The classes of the next year as the list fills them: how many come to each class and section, and where the seats will grow. Folded
 * until it is wanted. On a draft (`editable`) the sections of a class are changed from here, and its students put in them again; not while
 * changes on the page are `unsaved`, since they are not counted here yet.
 */
export function NextClasses({ promotion, editable, unsaved }: { promotion: Promotion; editable: boolean; unsaved: boolean }) {
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState<string | null>(null);
  const classes = nextClasses(promotion);
  const students = classes.reduce((sum, c) => sum + c.students, 0);
  const tight = classes.filter((c) => c.places.some((p) => p.seats !== null && p.students > p.seats)).length;
  const picked = classes.find((c) => c.target.classId === classId);

  return (
    <section aria-label={`Classes in ${promotion.toYear.name}`} className="@container overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-primary/20"
      >
        <LayoutGrid className="size-4 text-primary" aria-hidden />
        <span className="text-section-heading">Classes in {promotion.toYear.name}</span>
        <span className="text-xs font-semibold text-foreground-muted">
          {plural(students, "student")} in {plural(classes.filter((c) => c.students > 0).length, "class")}
          {tight > 0 && ` · more seats in ${plural(tight, "class")}`}
        </span>
        <ChevronDown className={cn("ml-auto size-4 text-foreground-muted transition-transform", !open && "-rotate-90")} aria-hidden />
      </button>
      {open && (
        <div className="space-y-3 border-t border-border p-4">
          {unsaved && <p className="text-sm text-foreground-muted">These numbers are from the last save. Save your changes to see them here, or to change sections.</p>}
          <ul className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {classes.map((c) => (
              <ClassTile key={c.target.classId} c={c} onSections={editable && !unsaved ? () => setClassId(c.target.classId) : undefined} />
            ))}
          </ul>
        </div>
      )}
      {picked && <SectionsDialog promotion={promotion} next={picked} onClose={() => setClassId(null)} />}
    </section>
  );
}

function ClassTile({ c, onSections }: { c: NextClass; onSections?: () => void }) {
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border bg-background/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-foreground">{c.target.className}</p>
        <p className="text-xs font-semibold text-foreground-muted">{plural(c.students, "student")}</p>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {c.places.map((p) => {
          const grows = p.seats !== null && p.students > p.seats;
          return (
            <li key={p.id} title={grows ? "Seats are added when the year starts" : undefined} className={cn("rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-inset", grows ? "bg-warning-soft text-warning ring-warning-line" : "bg-surface text-foreground ring-border")}>
              {p.name === null ? "Seats" : p.name}: {fill(p.students, p.seats)}
              {p.added && " · new"}
            </li>
          );
        })}
      </ul>
      {onSections && (
        <button type="button" className={cn(quietButtonClass, "mt-auto self-start")} aria-label={`Sections of ${c.target.className}`} onClick={onSections}>
          Change sections
        </button>
      )}
    </li>
  );
}
