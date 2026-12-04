import { BookOpen, CalendarRange, Coffee } from "lucide-react";
import { useMinutesNow } from "../../hooks/useMinutesNow";
import { useGetMyWeekQuery } from "../../redux/api/timetableApi";
import type { MyDayDuty, MyLesson, MyRow, MyWeek } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { weekdayDay } from "../../utils/exams";
import { cn } from "../../utils/helpers";
import { dutyIn, periodCount } from "../../utils/teacherDay";
import { periodNow } from "../../utils/timetable";
import { clockToMinutes, withoutArrival } from "../../utils/timings";
import { KpiCard } from "../dashboard/school/KpiCard";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { DayExams } from "./DayExams";

const periods = (rows: MyRow[]) => rows.filter((r) => r.kind === "period");
const keyOf = (l: MyLesson) => `${l.classId}:${l.sectionId ?? ""}:${l.subjectName}:${l.start}`;

/** One lesson of mine: the class, the subject, and what today's arrangement says of it. */
function Lesson({ lesson, small = false, duty }: { lesson: MyLesson; small?: boolean; duty?: MyDayDuty }) {
  return (
    <span className="block min-w-0 leading-tight">
      {/* A long class name wraps on a Today card; only the small week-table cell cuts it. */}
      <span className={cn("block font-bold text-foreground", small ? "truncate text-xs" : "break-words")}>{lesson.label}</span>
      <span className={cn("block truncate", small ? "text-[11px] font-medium opacity-75" : "mt-0.5 text-sm text-foreground")}>{lesson.helper ? `${lesson.subjectName} · Helper` : lesson.subjectName}</span>
      {lesson.inPlaceOf && <span className="block text-xs font-semibold text-warning">{`in place of ${lesson.inPlaceOf}`}</span>}
      {lesson.takenBy && <span className="block text-xs font-semibold text-warning">{`${lesson.takenBy} takes it`}</span>}
      {lesson.exam && <span className="block text-xs font-semibold text-primary">{`${lesson.exam}: no class`}</span>}
      {duty && !lesson.exam && !lesson.takenBy && <span className="block text-xs font-semibold text-warning">{`Exam duty in ${duty.room} at this time`}</span>}
    </span>
  );
}

/** Today, period by period: what I teach, or Free; the one going on marked. */
function Today({ today, minutes }: { today: MyWeek["today"]; minutes: number }) {
  const going = periodNow({ date: today.date, slots: today.rows }, minutes);
  const nothing = today.holiday ? `No classes today: ${today.holiday}` : today.off ? "You do not come today" : today.rows.length === 0 ? "No classes today" : null;
  return (
    <section aria-label="Today" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-section-heading">Today</h2>
        <span className="text-sm text-foreground-muted">{weekdayDay(today.date)}</span>
      </div>
      <DayExams exams={today.exams} duties={today.duties} />
      {nothing ? (
        <Card className="px-5 py-6 text-center text-sm text-foreground-muted">{nothing}</Card>
      ) : (
        <ul aria-label="Today's periods" className="flex flex-wrap items-stretch gap-2">
          {withoutArrival(today.rows).map((row) => {
            const time = `${row.start} to ${row.end}`;
            if (row.kind !== "period") {
              return (
                <li key={`${row.start}-${row.kind}`} className="flex w-24 shrink-0 flex-col justify-center rounded-[var(--radius-card)] border border-dashed border-border bg-surface-muted/60 px-2.5 py-3 text-sm text-foreground-muted">
                  <span className="font-bold">{row.label}</span>
                  <span className="text-xs">{time}</span>
                </li>
              );
            }
            const duty = dutyIn(row, today.duties);
            const free = row.lessons.length === 0 && !duty;
            const now = going !== null && row.period === going;
            return (
              <li
                key={row.start}
                aria-label={row.label}
                className={cn(
                  "min-w-[7rem] max-w-[14rem] flex-1 space-y-2 rounded-[var(--radius-card)] border px-3 py-3 shadow-card",
                  free ? "border-success-line bg-success-soft" : row.lessons.length === 0 ? "border-warning-line bg-warning-soft" : "border-border bg-surface",
                  now && "!border-primary ring-2 ring-primary/30"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-foreground-muted">{row.label}</span>
                  {now && <Badge tone="primary">Now</Badge>}
                </div>
                <p className="text-xs text-foreground-muted">{time}</p>
                {free ? <p className="text-sm font-bold text-success">Free</p> : row.lessons.map((l) => <Lesson key={keyOf(l)} lesson={l} duty={duty} />)}
                {row.lessons.length === 0 && duty && <p className="text-sm font-bold text-warning">{`Exam duty: ${duty.room}`}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The week as a table: a column for each day, a row for each time; a period with nothing of mine says Free. */
function Week({ days, todayDay }: { days: MyWeek["days"]; todayDay: number }) {
  const rows = new Map<string, MyRow>();
  for (const d of days) for (const row of withoutArrival(d.rows)) if (!rows.has(`${row.start}-${row.kind}`)) rows.set(`${row.start}-${row.kind}`, row);
  const ordered = [...rows.entries()].sort(([, a], [, b]) => (clockToMinutes(a.start) ?? 0) - (clockToMinutes(b.start) ?? 0));
  return (
    <section aria-label="Week" className="space-y-3">
      <h2 className="text-section-heading">This week</h2>
      <div className="relative overflow-x-auto rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
        <table aria-label="My weekly periods" className="w-full min-w-[44rem] table-fixed border-collapse text-sm">
          <thead>
            <tr className="bg-surface-muted text-left text-xs font-bold uppercase tracking-wider text-foreground-muted">
              <th scope="col" className="w-32 px-3 py-2.5">
                Period
              </th>
              {days.map((d) => (
                <th key={d.day} scope="col" aria-current={d.day === todayDay ? "date" : undefined} className={cn("px-2 py-2.5", d.day === todayDay && "bg-primary-soft text-primary-deep")}>
                  {d.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ordered.map(([key, row]) =>
              row.kind !== "period" ? (
                <tr key={key} className="bg-surface-muted/70">
                  <th scope="row" className="px-3 py-1.5 text-left text-xs font-semibold text-foreground-muted">
                    {row.label}
                  </th>
                  <td colSpan={days.length} className="px-2 py-1.5 text-center text-xs text-foreground-muted">{`${row.start} to ${row.end}`}</td>
                </tr>
              ) : (
                <tr key={key} className="border-t border-border">
                  <th scope="row" className="px-3 py-1.5 text-left align-middle">
                    <span className="block whitespace-nowrap text-sm font-bold text-foreground">{row.label}</span>
                    <span className="block whitespace-nowrap text-xs font-normal text-foreground-muted">{`${row.start} to ${row.end}`}</span>
                  </th>
                  {days.map((d) => {
                    const here = d.rows.find((r) => r.kind === "period" && r.start === row.start);
                    return (
                      <td key={d.day} className="px-1.5 py-1.5">
                        {!here ? (
                          <div className="flex min-h-14 items-center justify-center text-foreground-muted/60">
                            <span aria-hidden>–</span>
                            <span className="sr-only">No period</span>
                          </div>
                        ) : here.lessons.length > 0 ? (
                          <div className="flex min-h-14 flex-col justify-center gap-1 rounded-lg border border-primary/30 bg-primary-soft px-2 py-1.5 text-primary-deep">
                            {here.lessons.map((l) => (
                              <Lesson key={keyOf(l)} lesson={l} small />
                            ))}
                          </div>
                        ) : (
                          <div className={cn("flex min-h-14 items-center justify-center rounded-lg text-xs font-bold", d.off ? "bg-surface-muted text-foreground-muted" : "bg-success-soft text-success")}>
                            {d.off ? "Day off" : "Free"}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * My periods (2026-12-03): for any teacher, which class and subject they teach at what time, today and through the week, and where they are
 * free; then each of their classes with its subjects. A class whose timetable is not published says so, so its time is not read as free.
 */
export function MyPeriods() {
  const res = useGetMyWeekQuery(undefined, { refetchOnMountOrArgChange: true });
  const minutes = useMinutesNow();
  const week = res.data?.data;
  if (res.isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  if (!week) return <Card className="px-5 py-10 text-center text-sm text-foreground-muted">{getApiError(res.error)?.message ?? "Could not load your periods."}</Card>;

  // A period of a class that writes an exam today is not held; one spent on exam duty is not free.
  const { busy, free } = periodCount(week.today.holiday || week.today.off ? [] : week.today.rows, week.today.duties);
  const inAWeek = week.days.reduce((sum, d) => sum + periods(d.rows).reduce((n, r) => n + r.lessons.length, 0), 0);
  const waiting = week.classes.filter((c) => !c.published).length;

  return (
    <div className="space-y-6">
      <section aria-label="My periods at a glance" className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Periods today" value={String(busy)} hint="You teach" icon={BookOpen} tone="primary" index={0} />
        <KpiCard label="Free today" value={String(free)} hint="Periods with no class" icon={Coffee} tone="success" index={1} />
        <KpiCard label="Periods a week" value={String(inAWeek)} hint={`${week.classes.length} ${week.classes.length === 1 ? "class" : "classes"}`} icon={CalendarRange} tone="info" index={2} />
      </section>
      {waiting > 0 && (
        <p className="rounded-xl border border-warning-line bg-warning-soft px-4 py-2 text-sm font-semibold text-warning">
          {`${waiting} of your classes ${waiting === 1 ? "has" : "have"} no published timetable yet: ${waiting === 1 ? "its" : "their"} periods are not shown`}
        </p>
      )}
      <Today today={week.today} minutes={minutes} />
      {week.days.length > 0 && <Week days={week.days} todayDay={week.today.day} />}
      <section aria-label="My classes and subjects" className="space-y-3">
        <h2 className="text-section-heading">{`Classes and subjects (${week.classes.length})`}</h2>
        {week.classes.length === 0 ? (
          <Card className="px-5 py-6 text-center text-sm text-foreground-muted">No class is given to you to teach yet</Card>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {week.classes.map((c) => (
              <li key={`${c.classId}:${c.sectionId ?? ""}`} aria-label={c.label} className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3 shadow-card">
                <p className="font-bold text-foreground">{c.label}</p>
                <p className="mt-0.5 text-sm text-foreground">{c.subjects.join(", ")}</p>
                <p className={cn("mt-1 text-xs", c.published ? "text-foreground-muted" : "font-semibold text-warning")}>
                  {c.published ? `${c.periods} ${c.periods === 1 ? "period" : "periods"} a week` : "Timetable not published yet"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
