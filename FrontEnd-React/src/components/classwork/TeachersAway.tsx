import { clock12 } from "../../utils/clock";
import { UserCheck, UserX } from "lucide-react";
import { AWAY_WORDS } from "../../constants/teachersAway";
import type { AwayClass, AwayTeacher } from "../../types";
import { dayRange } from "../../utils/calendar";
import { cn } from "../../utils/helpers";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";

function Teacher({ teacher, classLabel, framed }: { teacher: AwayTeacher; classLabel: string | null; framed: boolean }) {
  const away = teacher.today ? AWAY_WORDS[teacher.today.status] : null;
  return (
    <li aria-label={teacher.name} className={cn("rounded-xl border px-4 py-3", framed ? "border-danger-line! bg-danger-soft" : "border-border bg-surface")}>
      <div className="flex flex-wrap items-center gap-2">
        <UserX className="size-4 shrink-0 text-danger" aria-hidden />
        <span className="font-bold text-foreground">{teacher.name}</span>
        {away && <Badge tone={away.tone}>{away.word}</Badge>}
        <span className="text-xs text-foreground-muted">{[classLabel, teacher.subjects.join(", ")].filter(Boolean).join(" · ")}</span>
      </div>
      {teacher.today && teacher.today.periods.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm text-foreground">
          {teacher.today.periods.map((p) => (
            <li key={`${p.period}:${p.subjectName}`} className={p.substitute ? undefined : "font-semibold text-warning"}>
              {`Period ${p.period} (${clock12(p.start)}) ${p.subjectName}: ${p.substitute ? `${p.substitute} takes it` : "no substitute yet"}`}
            </li>
          ))}
        </ul>
      )}
      {teacher.leaves.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-foreground-muted">
          {teacher.leaves.map((l) => (
            <li key={l.fromDate}>{`Leave ${dayRange(l.fromDate, l.toDate)}: ${l.status === "approved" ? "approved" : "asked"}`}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Who of my class's teachers is not here: absent or on leave today (with their periods and who takes them), and leave asked or approved for
 * days to come. For the class teacher, Mother teacher and helper. `showClass` names the class where more than one is listed.
 */
export function TeachersAway({ classes, showClass = false, framed = false }: { classes: AwayClass[]; showClass?: boolean; /** One card with the names in it, for a narrow column (a teacher's home). */ framed?: boolean }) {
  const rows = classes.flatMap((c) => c.teachers.map((teacher) => ({ key: `${c.classId}:${c.sectionId ?? ""}:${teacher.teacherId}`, teacher, label: showClass ? c.label : null })));
  return (
    <section aria-label="Teachers away" className={cn("space-y-3", framed && "rounded-[var(--radius-card)] border border-border bg-surface p-5 shadow-card")}>
      <h2 className="text-section-heading">Teachers away</h2>
      {rows.length === 0 ? (
        <Card className="flex items-center gap-2 px-5 py-4 text-sm text-foreground-muted">
          <UserCheck className="size-4 text-success" aria-hidden />
          No teacher of your class is marked away
        </Card>
      ) : (
        <ul aria-label="Teachers of your class who are away" className={framed ? "space-y-2" : "grid gap-3 md:grid-cols-2 xl:grid-cols-3"}>
          {rows.map((r) => (
            <Teacher key={r.key} teacher={r.teacher} classLabel={r.label} framed={framed} />
          ))}
        </ul>
      )}
    </section>
  );
}
