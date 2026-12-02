import { CalendarDays, Clock3 } from "lucide-react";
import { Link } from "react-router";
import { DAY_NAMES } from "../../constants/timetable";
import type { TeacherWeek } from "../../types";
import { cn } from "../../utils/helpers";
import { placementText } from "../../utils/timetablePlacement";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";

/** A teacher's weekly lessons and every subject they were assigned, shared by their detail tab and full timetable page. */
export function TeacherWeekPanel({ week }: { week: TeacherWeek }) {
  const { teacher } = week;
  const days = [1, 2, 3, 4, 5, 6, ...(week.lessons.some((lesson) => lesson.day === 7) ? [7] : [])];
  const over = (day: number) => teacher.maxPerDay !== null && (week.perDay[String(day)] ?? 0) > teacher.maxPerDay;
  const placedOf = (teaches: { classId: string; sectionId: string | null; subjectId: string }) =>
    week.lessons.filter((lesson) => lesson.classId === teaches.classId && lesson.sectionId === teaches.sectionId && lesson.subjectId === teaches.subjectId).length;
  const toPlace = week.teaches.filter((teaches) => placedOf(teaches) < teaches.periodsPerWeek);

  return (
    <div className="space-y-5">
      {!teacher.isActive && <p className="rounded-xl bg-warning-soft px-4 py-2.5 text-sm font-medium text-warning">{teacher.name} has left. These are the lessons that were theirs.</p>}

      <section aria-label={`${teacher.name}'s weekly timetable`} className="rounded-2xl border border-border bg-surface p-4 shadow-card">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-section-heading"><CalendarDays className="size-5 text-primary" aria-hidden /> Weekly timetable</h2>
            <p className="mt-1 text-sm text-foreground-muted">{week.week} scheduled period{week.week === 1 ? "" : "s"} this week{teacher.maxPerWeek !== null ? ` · limit ${teacher.maxPerWeek}` : ""}</p>
          </div>
          {toPlace.length > 0 && <Badge tone="warning">{toPlace.length} subject{toPlace.length === 1 ? "" : "s"} still need periods</Badge>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {days.map((day) => {
            const lessons = week.lessons.filter((lesson) => lesson.day === day);
            const off = teacher.offDays.includes(day);
            return (
              <article key={day} className={cn("min-h-28 rounded-xl border border-border p-3", off && "bg-surface-muted")}> 
                <h3 className="flex items-center justify-between text-sm font-bold text-foreground">
                  {DAY_NAMES[day]}
                  <span className={cn("text-xs font-semibold", over(day) ? "text-warning" : "text-foreground-muted")}>{lessons.length}</span>
                </h3>
                {off ? (
                  <p className="mt-2 text-xs text-foreground-muted">Does not come</p>
                ) : lessons.length === 0 ? (
                  <p className="mt-2 text-xs text-foreground-muted">Free</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {lessons.map((lesson) => (
                      <li key={`${lesson.classId}:${lesson.sectionId}:${lesson.day}:${lesson.period}`} className={cn("rounded-lg border px-2 py-1.5 text-xs", lesson.published ? "border-border bg-background" : "border-dashed border-warning-line bg-warning-soft/50")}>
                        <p className="flex items-center gap-1 font-bold text-foreground"><Clock3 className="size-3" aria-hidden /> {lesson.start} – {lesson.end}</p>
                        <p className="mt-0.5 text-foreground">{lesson.label}</p>
                        <p className="text-foreground-muted">{lesson.subjectName}</p>
                        {lesson.room && <p className="text-foreground-muted">{lesson.room}</p>}
                        {!lesson.published && <p className="mt-0.5 font-semibold text-warning">Draft</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <Card className="p-4">
        <h2 className="text-section-heading">Assigned classes & subjects</h2>
        {week.teaches.length === 0 ? (
          <p className="mt-2 text-sm text-foreground-muted">No subject is assigned yet. Use the Classes & subjects tab to assign one.</p>
        ) : (
          <>
            <ul className="mt-3 flex flex-wrap gap-2">
              {week.teaches.map((teaches) => {
                const placed = placedOf(teaches);
                const done = placed >= teaches.periodsPerWeek;
                return (
                  <li key={`${teaches.classId}:${teaches.sectionId}:${teaches.subjectId}`}>
                    <Link to={`/school/timetable/class/${teaches.classId}/${teaches.sectionId ?? "none"}`} title={`Open timetable of ${teaches.label}`} className="rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                      <Badge tone={done ? "success" : "warning"}>{teaches.label} · {teaches.subjectName} · {placementText(placed, teaches.periodsPerWeek)}</Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {toPlace.length > 0 && <p className="mt-3 text-xs text-foreground-muted">Unplaced periods are included in the assignment, but they do not appear in the weekly timetable until a day and time are chosen.</p>}
          </>
        )}
      </Card>
    </div>
  );
}
