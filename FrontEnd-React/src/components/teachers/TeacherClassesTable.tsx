import { ArrowRight, Trash2, UserRoundCheck } from "lucide-react";
import { Link } from "react-router";
import type { TeacherClasses, TeacherTeaching, TeacherUnit } from "../../types";
import { cn } from "../../utils/helpers";
import { placementText } from "../../utils/timetablePlacement";
import { everyWeek, weeksText } from "../../utils/teacherPeriods";
import { Badge } from "../ui/Badge";

type OtherPeriods = NonNullable<TeacherClasses["periodsOnly"]>[number];

/** One class or section of the teacher: whether they are its class teacher, its subjects, and the periods they take of another teacher's subject. */
interface UnitGroup {
  key: string;
  unit: TeacherUnit;
  head: boolean;
  subjects: TeacherTeaching[];
  others: OtherPeriods[];
}

/** Class by class, in teaching order: the subjects' order first, then the periods of others' subjects, then posts with no subject. */
function byClass({ subjects, periodsOnly = [], classTeacherOf }: TeacherClasses): UnitGroup[] {
  const groups = new Map<string, UnitGroup>();
  const groupOf = (u: TeacherUnit) => {
    const key = `${u.academicYear.id}:${u.classId}:${u.sectionId ?? "-"}`;
    const group = groups.get(key) ?? { key, unit: u, head: false, subjects: [], others: [] };
    groups.set(key, group);
    return group;
  };
  for (const s of subjects) groupOf(s).subjects.push(s);
  for (const p of periodsOnly) groupOf(p).others.push(p);
  for (const p of classTeacherOf) groupOf(p).head = true;
  return [...groups.values()];
}

const cell = "px-4 py-2.5 align-middle";

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title="Remove"
      onClick={onClick}
      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface text-foreground-muted transition-colors hover:border-danger/40 hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/30"
    >
      <Trash2 className="size-4" aria-hidden />
    </button>
  );
}

/**
 * The classes and subjects of a teacher (2027-01-01, the owner: "UI accha karo, properly align karo"): one block for each class, in the colour it
 * has in the timetable above, with everything they teach there together (a subject of another teacher they take some weeks too), and fixed columns.
 * The class teacher of a class is only said here; it is changed and taken away with the button beside the weeks.
 */
export function TeacherClassesTable({
  classes,
  toneOf,
  timetableOf,
  mayRemove,
  mayRemovePeriods,
  teacherName,
  onPut,
  onRemoveSubject,
  onRemovePeriods,
}: {
  classes: TeacherClasses;
  /** The class's colour in the timetable above, when that is read. */
  toneOf?: (u: TeacherUnit) => { line: string };
  /** Where the class's own timetable is, for the people who make timetables. */
  timetableOf?: (u: TeacherUnit) => string;
  mayRemove: boolean;
  mayRemovePeriods: boolean;
  teacherName: string;
  /** Puts the periods of a subject that are not in the timetable yet; none for those who may not. */
  onPut?: (s: TeacherTeaching) => void;
  onRemoveSubject: (s: TeacherTeaching) => void;
  onRemovePeriods: (p: OtherPeriods) => void;
}) {
  const groups = byClass(classes);
  const years = new Set(groups.map((g) => g.unit.academicYear.id)).size;
  const actions = mayRemove || mayRemovePeriods;

  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-border">
      <table aria-label="Classes of the teacher" className="w-full min-w-[46rem] table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[30%]" />
          <col className="w-[28%]" />
          <col className="w-[14%]" />
          <col />
          {actions && <col className="w-16" />}
        </colgroup>
        <thead>
          <tr className="bg-surface-muted text-left text-xs font-bold uppercase tracking-wide text-foreground-muted">
            <th scope="col" className="px-4 py-3">Class</th>
            <th scope="col" className="px-4 py-3">Subject</th>
            <th scope="col" className="px-4 py-3">Periods a week</th>
            <th scope="col" className="px-4 py-3">In timetable</th>
            {actions && (
              <th scope="col" className="px-4 py-3">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        {groups.map((g) => {
          const rows = [
            ...g.subjects.map((s) => ({
              id: `s:${s.subjectId}`,
              name: s.subjectName,
              note: null as string | null,
              periods: s.periodsPerWeek,
              state: (
                <>
                  <Badge tone={s.placedPeriods >= s.periodsPerWeek ? "success" : "warning"}>{placementText(s.placedPeriods, s.periodsPerWeek)}</Badge>
                  {s.placedPeriods < s.periodsPerWeek && onPut && (
                    <button
                      type="button"
                      onClick={() => onPut(s)}
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-semibold text-primary-deep ring-1 ring-inset ring-primary/25 hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      Put in timetable
                      <ArrowRight className="size-3.5" aria-hidden />
                    </button>
                  )}
                </>
              ),
              remove: mayRemove ? <RemoveButton label={`Take ${s.subjectName} of ${s.label} away from ${teacherName}`} onClick={() => onRemoveSubject(s)} /> : null,
            })),
            // Periods in some weeks of another teacher's subject (2026-12-26): what they teach there, and whose subject it stays.
            ...g.others.map((p) => ({
              id: `o:${p.subjectId}`,
              name: p.subjectName,
              note: p.mainTeacher ? `${p.mainTeacher}'s subject` : null,
              periods: p.periods,
              state: <Badge tone="info">{everyWeek(p.weeks) ? "Only these periods" : `${weeksText(p.weeks)} only`}</Badge>,
              remove: mayRemovePeriods ? <RemoveButton label={`Take ${teacherName}'s ${p.subjectName} periods of ${p.label} out`} onClick={() => onRemovePeriods(p)} /> : null,
            })),
          ];
          const name = (
            <th scope="row" rowSpan={Math.max(1, rows.length)} aria-label={g.head ? `Class teacher of ${g.unit.label}` : g.unit.label} className={cn(cell, "border-r border-border text-left")}>
              <span className="flex items-center gap-3">
                {toneOf && <span aria-hidden className={cn("h-7 w-1 shrink-0 rounded-full", toneOf(g.unit).line)} />}
                {/* As wide for every class, so that the Class teacher tags stand under each other. */}
                <span className="min-w-20">
                  {timetableOf ? (
                    <Link to={timetableOf(g.unit)} title={`Open the timetable of ${g.unit.label}`} className="text-sm font-bold text-foreground hover:text-primary-deep hover:underline">
                      {g.unit.label}
                    </Link>
                  ) : (
                    <span className="text-sm font-bold text-foreground">{g.unit.label}</span>
                  )}
                  {years > 1 && <span className="block text-xs font-medium text-foreground-muted">{g.unit.academicYear.name}</span>}
                </span>
                {g.head && (
                  <Badge tone="primary" className="shrink-0 gap-1">
                    <UserRoundCheck className="size-3.5" aria-hidden />
                    Class teacher
                  </Badge>
                )}
              </span>
            </th>
          );
          return (
            <tbody key={g.key} className="border-t border-border">
              {rows.length === 0 ? (
                <tr className="h-13">
                  {name}
                  <td className={cn(cell, "text-foreground-muted")}>No subject yet</td>
                  <td className={cn(cell, "text-foreground-muted")}>–</td>
                  <td className={cn(cell, "text-foreground-muted")}>–</td>
                  {actions && <td />}
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={r.id} className="h-13">
                    {i === 0 && name}
                    <td className={cn(cell, "font-semibold text-foreground", i > 0 && "border-t border-border/60")}>
                      {r.name}
                      {r.note && <span className="block text-xs font-medium text-foreground-muted">{r.note}</span>}
                    </td>
                    <td className={cn(cell, "tabular-nums text-foreground", i > 0 && "border-t border-border/60")}>{r.periods}</td>
                    <td className={cn(cell, i > 0 && "border-t border-border/60")}>
                      <span className="flex flex-wrap items-center gap-2">{r.state}</span>
                    </td>
                    {actions && <td className={cn(cell, "text-right", i > 0 && "border-t border-border/60")}>{r.remove}</td>}
                  </tr>
                ))
              )}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}
