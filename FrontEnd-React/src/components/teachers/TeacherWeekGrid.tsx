import { Fragment } from "react";
import { Plus } from "lucide-react";
import { Link } from "react-router";
import { DAY_SHORT } from "../../constants/timetable";
import { TONES, type Tone } from "../../constants/tones";
import type { TeacherWeek } from "../../types";
import { clock12 } from "../../utils/clock";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";
import { dayAndMonth } from "../../utils/teacherChange";
import { openingDate, weekDayIso } from "../../utils/timetable";

/** Each class keeps one colour in the grid (danger is left out: red says something is wrong). */
const CLASS_TONES: Tone[] = ["primary", "success", "warning", "info", "navy"];

/** "9:35–10:15 AM", or "11:45 AM–12:25 PM" across noon. */
function range(start: string, end: string): string {
  const a = clock12(start);
  const b = clock12(end);
  const half = (t: string) => t.slice(-2);
  return half(a) === half(b) ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`;
}

/**
 * One teacher's own timetable (2026-12-26, owner: "kis class mein kaunsa subject kis time par dikhe, kind of timetable, sirf is teacher ka"):
 * a row for each period of the classes they teach (its time first), a column for each day, and in each box the class and the subject they
 * teach there. A box they have nothing in is left empty; a day they do not come is greyed. A class keeps its colour, and a box opens that
 * class's timetable (for the people who make timetables).
 */
export function TeacherWeekGrid({
  week,
  timetableOf,
  onPick,
  onOpen,
}: {
  week: TeacherWeek;
  timetableOf?: (classId: string, sectionId: string | null) => string;
  /** An empty box clicked (2026-12-26, the owner: "click karun to yahin assign ho jaaye, jaise class timetable mein"): its day and period. */
  onPick?: (day: number, period: number, start: string, end: string) => void;
  /**
   * A filled box clicked (2026-12-26, the owner: "click karne par remove kar paun, aisa nahi ki click karun to class timetable par navigate ho
   * jaaun"): the lesson, or the period given for a date only. Without it a filled box opens the class's timetable (`timetableOf`).
   */
  onOpen?: (box: { kind: "lesson"; lesson: TeacherWeek["lessons"][number] } | { kind: "day"; day: NonNullable<TeacherWeek["oneDays"]>[number] }) => void;
}) {
  const days = week.days && week.days.length > 0 ? week.days : [...new Set(week.lessons.map((l) => l.day))].sort((a, b) => a - b);
  // Without the rows (an older server), the times of the lessons themselves.
  const times =
    week.times && week.times.length > 0
      ? week.times
      : [...new Map(week.lessons.map((l) => [`${l.start}-${l.end}`, { start: l.start, end: l.end, periods: [l.period] }])).values()].sort((a, b) => a.start.localeCompare(b.start));
  // A class keeps its colour in every week: the classes they were given first, then any other they have a period in.
  const units = [...new Set([...week.teaches, ...week.lessons, ...(week.oneDays ?? [])].map((l) => `${l.classId}|${l.sectionId}`))];
  const toneOf = (l: { classId: string; sectionId: string | null }) => TONES[CLASS_TONES[units.indexOf(`${l.classId}|${l.sectionId}`) % CLASS_TONES.length]];
  const off = new Set(week.teacher.offDays);
  // A gap between one period and the next (lunch, a short break): a thin row with its time.
  const gapBefore = (i: number) => {
    if (i === 0) return null;
    const last = times.slice(0, i).reduce((m, r) => (r.end > m ? r.end : m), "");
    return times[i].start > last ? { start: last, end: times[i].start } : null;
  };

  // A period given to them for a date only (2026-12-26, the owner: "us week ke box par date"): on its box, in the week tab its date falls in.
  const today = todayInIndia();
  const shown = week.shownWeek ?? 1;
  const inMonth = openingDate(shown, today);
  const dated = (week.oneDays ?? []).filter((o) => weekDayIso(shown, inMonth, o.day) === o.date);

  if (days.length === 0 || times.length === 0) return <p className="text-sm text-foreground-muted">No period in the timetable yet.</p>;

  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table aria-label={`${week.teacher.name}'s timetable`} className="w-full min-w-[46rem] table-fixed border-collapse text-sm">
        <thead>
          <tr className="bg-surface-muted">
            <th scope="col" className="w-36 border-b border-border px-3 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-foreground-muted">
              Period
            </th>
            {days.map((day) => (
              <th key={day} scope="col" className={cn("border-b border-l border-border px-2 py-2.5 text-center text-sm font-bold", off.has(day) ? "text-foreground-muted" : "text-foreground")}>
                {DAY_SHORT[day]}
                <span className="ml-1.5 text-xs font-semibold text-foreground-muted">{off.has(day) ? "Off" : (week.perDay[String(day)] ?? 0)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {times.map((row, i) => (
            <Fragment key={`${row.start}-${row.end}`}>
            {gapBefore(i) && (
              <tr className="border-b border-border bg-warning-soft/50">
                <th scope="row" colSpan={days.length + 1} className="px-3 py-1 text-left text-xs font-semibold text-warning">
                  Break · {range(gapBefore(i)!.start, gapBefore(i)!.end)}
                </th>
              </tr>
            )}
            <tr className="border-b border-border last:border-b-0">
              <th scope="row" className="px-3 py-2 text-left align-middle">
                <p className="text-sm font-bold text-foreground">Period {row.periods.join(", ")}</p>
                <p className="text-xs font-medium tabular-nums text-foreground-muted">{range(row.start, row.end)}</p>
              </th>
              {days.map((day) => {
                const here = week.lessons.filter((l) => l.day === day && l.start === row.start && l.end === row.end);
                const once = dated.filter((o) => o.day === day && o.start === row.start && o.end === row.end);
                return (
                  <td key={day} className={cn("h-16 border-l border-border p-1.5 align-middle", off.has(day) && "bg-surface-muted")}>
                    {once.map((o) => {
                      const inner = (
                        <>
                          <span className="block truncate text-sm font-bold">{o.label}</span>
                          <span className="block truncate text-xs font-medium opacity-80">
                            {o.subjectName} · {dayAndMonth(o.date)} only
                          </span>
                        </>
                      );
                      const look = cn("mb-1 block w-full rounded-lg border border-dashed px-2 py-1.5 text-left last:mb-0", toneOf(o).chip);
                      const title = `${o.label} · ${o.subjectName}: only on ${dayAndMonth(o.date)} (${o.absentName}'s period)`;
                      return onOpen ? (
                        <button key={o.id} type="button" title={title} onClick={() => onOpen({ kind: "day", day: o })} className={cn(look, "cursor-pointer transition-opacity hover:opacity-80")}>
                          {inner}
                        </button>
                      ) : (
                        <div key={o.id} title={title} className={look}>
                          {inner}
                        </div>
                      );
                    })}
                    {here.length === 0 && once.length === 0 && onPick && !off.has(day) && (
                      <button
                        type="button"
                        aria-label={`Assign a class on ${DAY_SHORT[day]}, period ${row.periods[0]}`}
                        onClick={() => onPick(day, row.periods[0], row.start, row.end)}
                        className="group/box flex h-full min-h-12 w-full cursor-pointer items-center justify-center rounded-lg border border-dashed border-transparent text-xs font-semibold text-primary-deep transition-colors hover:border-primary/40 hover:bg-primary-soft/60 focus-visible:border-primary/40 focus-visible:outline-none"
                      >
                        <span className="flex items-center gap-1 opacity-0 transition-opacity group-hover/box:opacity-100 group-focus-visible/box:opacity-100">
                          <Plus className="size-3.5" aria-hidden />
                          Assign
                        </span>
                      </button>
                    )}
                    {here.map((l) => {
                      const tone = toneOf(l);
                      const box = (
                        <>
                          <span className="block truncate text-sm font-bold">{l.label}</span>
                          <span className="block truncate text-xs font-medium opacity-80">{l.subjectName}</span>
                        </>
                      );
                      const cls = cn("block rounded-lg px-2 py-1.5 ring-1 ring-inset", tone.chip, here.length > 1 && "mb-1 last:mb-0");
                      if (onOpen)
                        return (
                          <button
                            key={`${l.classId}:${l.subjectId}`}
                            type="button"
                            title={`${l.label} · ${l.subjectName}`}
                            onClick={() => onOpen({ kind: "lesson", lesson: l })}
                            className={cn(cls, "w-full cursor-pointer text-left transition-opacity hover:opacity-80")}
                          >
                            {box}
                          </button>
                        );
                      return timetableOf ? (
                        <Link key={`${l.classId}:${l.subjectId}`} to={timetableOf(l.classId, l.sectionId)} title={`${l.label} · ${l.subjectName}`} className={cn(cls, "transition-opacity hover:opacity-80")}>
                          {box}
                        </Link>
                      ) : (
                        <div key={`${l.classId}:${l.subjectId}`} title={`${l.label} · ${l.subjectName}`} className={cls}>
                          {box}
                        </div>
                      );
                    })}
                  </td>
                );
              })}
            </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
