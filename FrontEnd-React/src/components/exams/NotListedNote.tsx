import type { MarksSheet } from "../../types";

/**
 * Above a marks sheet: who is not on it and why (they do not take the subject), and who is on it only because their choice is not made yet
 * (2026-12-22). Without this a teacher would think a child has gone missing.
 */
export function NotListedNote({ sheet }: { sheet: Pick<MarksSheet, "skipped" | "students" | "subject"> }) {
  const skipped = sheet.skipped ?? 0;
  const open = sheet.students.filter((s) => s.choose).length;
  if (skipped === 0 && open === 0) return null;
  const children = (n: number) => `${n} ${n === 1 ? "child" : "children"}`;
  return (
    <p className="rounded-xl border border-border bg-surface-muted/50 px-4 py-2 text-sm text-foreground-muted">
      {skipped > 0 && <span className="block">{`${children(skipped)} of this class ${skipped === 1 ? "does" : "do"} not take ${sheet.subject.name}, so ${skipped === 1 ? "is" : "are"} not listed.`}</span>}
      {open > 0 && <span className="block">{`${children(open)} listed here ${open === 1 ? "has" : "have"} not chosen a subject yet. The school or the class teacher sets it in Student subjects.`}</span>}
    </p>
  );
}
