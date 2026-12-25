import { useCallback, useState, type CSSProperties } from "react";
import { Eye, Printer } from "lucide-react";
import { Button } from "@heroui/react";
import { useAuth } from "../../hooks/useAuth";
import { useGetGridQuery } from "../../redux/api/timetableApi";
import type { GridView, GridWeek, Lesson, UnitRef } from "../../types";
import { clock12 } from "../../utils/clock";
import { cn } from "../../utils/helpers";
import { buildModel, cellAt, teacherOf } from "../../utils/timetable";
import { withoutArrival } from "../../utils/timings";
import { PrintPortal } from "../documents/PrintPortal";
import { AppModal } from "../ui/AppModal";
import { Skeleton } from "../ui/Skeleton";

/** A colour that also comes out on paper (browsers leave backgrounds out when printing unless told). */
const ON_PAPER: CSSProperties = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" };
const WEEKS = [1, 2, 3, 4];

/** A period's times as a printed sheet has them: "8:30 – 9:10 AM", or "11:45 AM – 12:05 PM" across noon. */
function timeRange(start: string, end: string): string {
  const from = clock12(start);
  const to = clock12(end);
  return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)} – ${to}` : `${from} – ${to}`;
}

/** The weeks one timetable is for, in words: "Every week", "Week 1, 2 and 4", "Week 3". */
function weeksName(list: readonly number[]): string {
  if (list.length === WEEKS.length) return "Every week";
  if (list.length === 1) return `Week ${list[0]}`;
  return `Week ${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/** One table on the sheet: the weeks it is for, its timetable and Week 1's (to mark what is not the same; null for Week 1's own table). */
interface Sheet {
  name: string;
  view: GridView | undefined;
  base: GridView | null;
}

const subjectOf = (view: GridView, id: string) => view.allotments.find((a) => a.subjectId === id)?.subjectName ?? "A subject";
const teacherNameOf = (view: GridView, id: string | null) => (id ? (view.teachers.find((t) => t.id === id)?.name ?? null) : null);
/** What a period holds, in words ("Mathematics · Meena Singh"), to compare two weeks and to say what Week 1 has. */
function periodText(view: GridView, lessons: readonly Lesson[] | undefined): string {
  if (!lessons || lessons.length === 0) return "Nothing";
  const model = buildModel(view);
  return lessons
    .map((l) => [subjectOf(view, l.subjectId), teacherNameOf(view, teacherOf(model, l))].filter(Boolean).join(" · "))
    .sort()
    .join(", ");
}

/** The periods of a week that are not what Week 1 has there ("day:period"), each with what Week 1 has. None for Week 1's table, nor while a week is read. */
function changedPeriods({ view, base }: Sheet): Map<string, string> {
  const changed = new Map<string, string>();
  if (!view || !base) return changed;
  for (const day of view.days) {
    for (const slot of day.slots) {
      if (slot.period === null) continue;
      const usual = periodText(base, cellAt(base.cells, day.day, slot.period)?.lessons);
      if (usual !== periodText(view, cellAt(view.cells, day.day, slot.period)?.lessons)) changed.set(`${day.day}:${slot.period}`, usual);
    }
  }
  return changed;
}

/**
 * One week as a school puts its timetable up (2026-12-25, after a school's printed sheet): "Days" down the side, the periods across (the number
 * over the times), each lesson with its teacher; the lunch and the breaks between periods a plain grey column, nothing before the first period (the
 * assembly) or after the last. No dates (the owner: "date se lagta hai isi month ka hai"), so it holds every month. A period that is not what Week 1
 * has there is marked, with what Week 1 has in its title.
 */
function WeekTable({ sheet, titled }: { sheet: Sheet; /** Its name over it (when the sheet has more than one table). */ titled: boolean }) {
  const { name, view } = sheet;
  if (!view) return <Skeleton className="h-40 w-full" />;
  const reference = view.days.reduce((best, d) => (d.slots.length > best.slots.length ? d : best), view.days[0]);
  if (!reference) return null;
  const changed = changedPeriods(sheet);
  const slots = withoutArrival(reference.slots);
  const first = slots.findIndex((x) => x.period !== null);
  const last = slots.length - 1 - [...slots].reverse().findIndex((x) => x.period !== null);
  const columns = first < 0 ? [] : slots.slice(first, last + 1);
  const model = buildModel(view);
  return (
    <section className="space-y-1.5 break-inside-avoid">
      {titled && <h3 className="text-sm font-bold text-foreground">{name}</h3>}
      <div className="overflow-x-auto">
        <table aria-label={name} className="w-full min-w-[40rem] border-collapse border border-foreground/70 text-xs print:min-w-0">
          <thead>
            <tr className="bg-surface-muted" style={ON_PAPER}>
              <th scope="col" className="w-24 border border-foreground/70 px-2 py-1.5 text-center text-sm font-bold text-foreground">
                Days
              </th>
              {columns.map((slot, i) => (
                <th key={i} scope="col" className={cn("border border-foreground/70 px-1 py-1.5 text-center font-bold text-foreground", slot.period === null && "w-14")}>
                  <span className="block text-sm">{slot.period ?? (slot.kind === "lunch" ? "Lunch" : slot.label)}</span>{" "}
                  <span className="block text-[10px] font-semibold text-foreground-muted tabular-nums">{timeRange(slot.start, slot.end)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.days.map((day) => (
              <tr key={day.day}>
                <th scope="row" className="border border-foreground/70 px-2 py-2 text-center font-bold italic uppercase text-foreground">
                  {day.name}
                </th>
                {columns.map((slot, i) => {
                  if (slot.period === null) return <td key={i} style={ON_PAPER} className="border border-foreground/70 bg-surface-muted" />;
                  const cell = cellAt(view.cells, day.day, slot.period);
                  const usual = changed.get(`${day.day}:${slot.period}`);
                  return (
                    <td
                      key={i}
                      data-differs={usual !== undefined ? "" : undefined}
                      title={usual !== undefined ? `Week 1: ${usual}` : undefined}
                      style={usual !== undefined ? ON_PAPER : undefined}
                      className={cn("border border-foreground/70 px-1 py-1.5 text-center align-middle", usual !== undefined && "bg-warning-soft")}
                    >
                      {cell ? (
                        cell.lessons.map((l, n) => {
                          const teacher = teacherNameOf(view, teacherOf(model, l));
                          return (
                            <span key={n} className="block leading-tight">
                              <span className="block font-semibold text-foreground">{subjectOf(view, l.subjectId)}</span>{" "}
                              {teacher && <span className="block text-[10px] text-foreground-muted">{teacher}</span>}
                            </span>
                          );
                        })
                      ) : (
                        <span className="text-foreground-muted/60">–</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The subjects of the tables on the sheet, in the order they first come, each with who teaches it ("No teacher" when nobody). */
function subjectTeachers(sheets: readonly Sheet[]): { subject: string; teachers: string[] }[] {
  const found = new Map<string, Set<string>>();
  for (const { view } of sheets) {
    if (!view) continue;
    const model = buildModel(view);
    for (const cell of [...view.cells].sort((a, b) => a.day - b.day || a.period - b.period)) {
      for (const l of cell.lessons) {
        const subject = subjectOf(view, l.subjectId);
        const teacher = teacherNameOf(view, teacherOf(model, l));
        const set = found.get(subject) ?? new Set<string>();
        if (teacher) set.add(teacher);
        found.set(subject, set);
      }
    }
  }
  return [...found].map(([subject, teachers]) => ({ subject, teachers: [...teachers] }));
}

/**
 * The printed sheet (2026-12-25, after a school's own sheet): the class teacher at the left, the school, "Class timetable" and which weeks in the
 * middle, the class at the right; the tables; who teaches what. When the weeks are not all the same, a line says which Monday makes each week.
 */
function TimetableSheet({ school, classTeacher, label, which, keyed, sheets }: { school: string | null; classTeacher: string | null; label: string; which: string; keyed: boolean; sheets: Sheet[] }) {
  const teachers = subjectTeachers(sheets);
  const marked = sheets.some((s) => changedPeriods(s).size > 0);
  return (
    <div className="space-y-3 bg-surface text-foreground">
      <header className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3">
        <p className="text-left text-sm">
          <b>Class teacher:</b> {classTeacher ?? "Not chosen yet"}
        </p>
        <div className="space-y-0.5 text-center">
          {school && <p className="text-base font-bold uppercase tracking-wide">{school}</p>}
          <p className="text-xs font-bold uppercase tracking-widest">Class timetable</p>
          <p className="text-sm font-semibold text-foreground">{which}</p>
        </div>
        <p className="text-right text-sm">
          <b>Class:</b> {label}
        </p>
      </header>
      {keyed && (
        <p data-testid="week-key" className="text-center text-[11px] text-foreground-muted">
          Week 1: Monday 1st – 7th · Week 2: 8th – 14th · Week 3: 15th – 21st · Week 4: 22nd on
        </p>
      )}
      {sheets.map((s) => (
        <WeekTable key={s.name} sheet={s} titled={sheets.length > 1} />
      ))}
      {marked && (
        <p className="flex items-center gap-1.5 text-xs text-foreground-muted">
          <span aria-hidden style={ON_PAPER} className="inline-block size-3 rounded-sm border border-warning-line bg-warning-soft" />
          Not the same as Week 1
        </p>
      )}
      {teachers.length > 0 && (
        <ul aria-label="Subjects and their teachers" className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
          {teachers.map((t) => (
            <li key={t.subject}>
              <b>{t.subject}:</b> {t.teachers.length > 0 ? t.teachers.join(", ") : "No teacher"}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Preview timetable (2026-12-25, the owner: a real school's timetable, with the class teacher, day-wise subjects and their teachers, Print, Weekly and
 * Monthly, and what is not like Week 1 marked; then "date hatao ... print karke chipkaye to har mahine karna hoga"). It has no dates: one print holds
 * every month. Weeks 2 to 4 that follow Week 1 are one table with it ("Every week" when all do); a week of its own is a table of its own. Weekly is the
 * table of the week on screen, Monthly all of them. What is saved is shown; a week of its own is read once, the others read nothing more.
 */
export function MonthPreview({
  unit,
  label,
  classTeacher,
  week,
  weeks,
  onClose,
}: {
  unit: UnitRef;
  label: string;
  classTeacher: string | null;
  /** The week on screen: what Weekly shows. */
  week: number;
  weeks: GridWeek[] | undefined;
  onClose: () => void;
}) {
  const { tenant } = useAuth();
  const [mode, setMode] = useState<"week" | "month">("week");
  const [printing, setPrinting] = useState(false);
  const printed = useCallback(() => setPrinting(false), []);
  // Each week's timetable: its own, or Week 1's. The weeks each one is for.
  const source = (w: number) => (w > 1 && weeks?.find((x) => x.week === w)?.own ? w : 1);
  const sources = [...new Set(WEEKS.map(source))];
  const weeksOf = (from: number) => WEEKS.filter((w) => source(w) === from);
  const shownSources = mode === "week" ? [source(week)] : sources;
  const needs = (w: number) => shownSources.includes(w);
  const week1 = useGetGridQuery({ ...unit });
  const week2 = useGetGridQuery({ ...unit, week: 2 }, { skip: !needs(2) });
  const week3 = useGetGridQuery({ ...unit, week: 3 }, { skip: !needs(3) });
  const week4 = useGetGridQuery({ ...unit, week: 4 }, { skip: !needs(4) });
  const views: Record<number, GridView | undefined> = { 1: week1.data?.data, 2: week2.data?.data, 3: week3.data?.data, 4: week4.data?.data };
  const sheets: Sheet[] = shownSources.map((from) => ({ name: weeksName(weeksOf(from)), view: views[from], base: from === 1 ? null : (views[1] ?? null) }));
  const which = sheets.length > 1 ? "Week 1 to Week 4" : (sheets[0]?.name ?? "");
  const sheet = <TimetableSheet school={tenant?.name ?? null} classTeacher={classTeacher} label={label} which={which} keyed={sources.length > 1} sheets={sheets} />;

  return (
    <AppModal title={`${label} timetable`} icon={Eye} size="lg" dialogClassName="sm:max-w-[60rem]!" inlineHeader onClose={onClose}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label="Show" className="inline-flex rounded-xl border border-border bg-surface p-1">
          {(
            [
              ["week", "Weekly"],
              ["month", "Monthly"],
            ] as const
          ).map(([value, text]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setMode(value)}
              className={cn("cursor-pointer rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20", mode === value ? "bg-primary text-white" : "text-foreground-muted hover:text-foreground")}
            >
              {text}
            </button>
          ))}
        </div>
        <Button variant="secondary" onPress={() => setPrinting(true)}>
          <Printer className="size-4" aria-hidden />
          Print
        </Button>
      </div>
      {/* The sheet as a page of paper (2026-12-25, the owner: "thoda chhota karo width aur real time table jaisa dikhe"). */}
      <div data-testid="timetable-paper" className="rounded-lg border border-border bg-surface p-5 shadow-card">
        {sheet}
      </div>
      {printing && (
        <PrintPortal onDone={printed}>
          <style>{"@media print { @page { size: A4 landscape; margin: 8mm; } }"}</style>
          {sheet}
        </PrintPortal>
      )}
    </AppModal>
  );
}
