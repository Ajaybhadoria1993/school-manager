import { SUBJECT_COLORS, DAY_SHORT } from "../../constants/timetable";
import type { MyClassTimetable } from "../../types";
import { cn } from "../../utils/helpers";
import { subjectColors } from "../../utils/timetable";
import { Card } from "../ui/Card";

/** What the class studies: each subject with its teacher, how many periods it has in the week and on which days. */
export function ClassSubjects({ subjects }: { subjects: MyClassTimetable["subjects"] }) {
  const colors = subjectColors({ allotments: subjects });
  return (
    <section aria-label="Subjects" className="space-y-3">
      <h2 className="text-section-heading">{`Subjects (${subjects.length})`}</h2>
      {subjects.length === 0 ? (
        <Card className="px-5 py-6 text-center text-sm text-foreground-muted">No subject is given to this class yet</Card>
      ) : (
        <ul aria-label="Subjects of the class" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {subjects.map((s) => (
            <li key={s.subjectId} aria-label={s.name} className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <span className={cn("truncate rounded-lg border px-2 py-0.5 text-sm font-bold", colors.get(s.subjectId) ?? SUBJECT_COLORS[0])}>{s.name}</span>
                <span className="truncate text-sm font-semibold text-foreground">{s.teacherName ?? "No teacher"}</span>
              </div>
              <p className="mt-2 text-xs text-foreground-muted">
                {s.periods === 0 ? "Not in the week yet" : `${s.periods} ${s.periods === 1 ? "period" : "periods"} a week · ${s.days.map((d) => DAY_SHORT[d]).join(", ")}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
