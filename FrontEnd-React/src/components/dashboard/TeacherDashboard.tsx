import { useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router";
import { BookOpen, NotebookPen, School, Users } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useCan } from "../../hooks/useCan";
import { useClassDay } from "../../hooks/useClassDay";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useGetDayDiaryQuery, useGetMyClassesQuery } from "../../redux/api/classroomApi";
import { useGetMyDayQuery, useGetMyTeacherQuery } from "../../redux/api/timetableApi";
import type { MyClass } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { dutyIn, held as heldLessons, noNumbers, periodCount, seesAttendanceOf, unitKeyOf, written } from "../../utils/teacherDay";
import { cn } from "../../utils/helpers";
import { givenThisYear } from "../../utils/teacherLoad";
import { todayInIndia } from "../../utils/students";
import { useHeaderSlot } from "../layout/HeaderSlot";
import { MyLeaveCard, MyLeaveChip } from "../leaves/MyLeaveHome";
import { Card } from "../ui/Card";
import { ClassTeachersAway } from "./ClassTeachersAway";
import { MyClasses } from "./MyClasses";
import { MyExamDuties } from "./MyExamDuties";
import { OralsToday } from "./OralsToday";
import { ClassDay } from "./teacher/ClassDay";
import { ComingUp, LeavesWaiting, SpecialDayToday } from "./teacher/ComingUp";
import { DayPeriods } from "./teacher/DayPeriods";
import { DayPicker } from "./teacher/DayPicker";
import { MyAttendanceTile } from "./teacher/MyAttendanceTile";
import { STAT_FRAME, STAT_LINK, STAT_VALUE, Segments, StatHead } from "./teacher/StatCard";
import { TeacherSearch } from "./teacher/TeacherSearch";

const NO_CLASSES: MyClass[] = [];
const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`));

/** One of the day's figures: its name, the number (a dash while it is not known), a line under it and a bar. A `href` makes it a link. */
function Stat({ label, icon, iconClass, value, hint, bar, href }: { label: string; icon: ReactNode; iconClass: string; value: ReactNode; hint?: string; bar?: ReactNode; href?: string | null }) {
  const body = (
    <div role="group" aria-label={label} className="flex min-w-0 flex-1 flex-col">
      <StatHead icon={icon} iconClass={iconClass} label={label} />
      <span className={cn(STAT_VALUE, "whitespace-nowrap")}>{value ?? "–"}</span>
      {hint && <span className="mt-1 block truncate text-caption-subtle">{hint}</span>}
      {bar && <div className="mt-auto pt-3">{bar}</div>}
    </div>
  );
  return href ? (
    <Link to={href} className={cn(STAT_FRAME, STAT_LINK)}>
      {body}
    </Link>
  ) : (
    <div className={STAT_FRAME}>{body}</div>
  );
}

/** "20/25" with the whole smaller than the part. */
const outOf = (part: number, whole: number) => (
  <>
    {part}
    <span className="text-[0.65em] font-semibold text-foreground-muted">{`/${whole}`}</span>
  </>
);

/**
 * The home of a signed-in teacher (2026-12-03, user: "details faili hui hain, important data dikhao, date filter arrows ke saath, search"):
 * a greeting with their post and how their own leave stands as small chips, the day with arrows, a search over their students and classes (in the top bar on a wide
 * screen), the day's four figures, then the day's periods across the page, and under them their class (who is absent, leave waiting) and their
 * classes, with the teachers away and what is coming at the side (the look of 2026-12-05). The day is kept in the address. It does not show
 * the school's setup, numbers or shortcuts: those are for the people who run the school.
 */
export function TeacherDashboard() {
  const { user } = useAuth();
  const can = useCan();
  const today = useMemo(() => todayInIndia(), []);
  const [hour] = useState(() => new Date().getHours());
  const [params, setParams] = useSearchParams();
  const asked = params.get("date");
  const date = asked && isDay(asked) ? asked : today;
  const isToday = date === today;
  const future = date > today;

  const me = useGetMyTeacherQuery();
  const myClasses = useGetMyClassesQuery().data?.data.items;
  const classes = myClasses ?? NO_CLASSES;
  const seesPeriods = can("timetable.view", "timetable.edit");
  const seesDiary = can("classwork.view", "progress.view");
  const day = useGetMyDayQuery(date, { skip: !seesPeriods, refetchOnMountOrArgChange: true });
  const diary = useGetDayDiaryQuery({ view: "mine", date }, { skip: future || !seesDiary, refetchOnMountOrArgChange: true });

  // The classes whose attendance is theirs to see that day; the figure on top is about the first (their own).
  const held = classes.filter((c) => seesAttendanceOf(c, isToday));
  const classDay = useClassDay(held[0], date, today).currentData?.data;
  const posts = classes.some((c) => c.isClassTeacher || c.isHelper);
  const headerSlot = useHeaderSlot();
  const wide = useMediaQuery("(min-width: 1024px)");
  const inBar = headerSlot && wide ? headerSlot : null;

  if (!user) return null;

  const t = me.data?.data;
  // What they were given is said once their classes are here, so it never says "Nothing yet" while they are being read.
  const about = t ? [t.designation, t.employeeCode, myClasses ? givenThisYear(t.load, myClasses) : null].filter(Boolean).join(" · ") : null;
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const periods = day.currentData?.data;
  const count = periods ? periodCount(periods.rows, periods.duties) : null;
  const items = future ? [] : (diary.currentData?.data.items ?? []);
  const work = !future && diary.currentData ? written(diary.currentData.data.items) : null;
  const instead = classDay ? noNumbers(classDay) : null;
  const lessons = heldLessons(periods?.rows.flatMap((r) => r.lessons) ?? []);
  const taughtToday = [...new Map(lessons.map((l) => [unitKeyOf(l), l.label])).values()];
  // One piece of the bar under Periods for each period of the day, in order: theirs, or free.
  const periodParts = (periods?.rows ?? [])
    .filter((r) => r.kind === "period")
    .map((r) => ({ size: 1, tone: heldLessons(r.lessons).length > 0 ? "bg-primary" : dutyIn(r, periods?.duties) ? "bg-orange" : "bg-border" }));

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <h1 className="text-page-heading">
            {greeting}, {user.name.split(" ")[0]}
          </h1>
          <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
            {about && (
              <ul aria-label="About me" className="flex flex-wrap gap-2">
                {about.split(" · ").map((part, i) => (
                  <li key={part} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", i === 0 && t?.designation ? "border-primary/20! bg-primary-soft text-primary-deep" : "border-border bg-surface text-foreground-secondary")}>
                    {part}
                  </li>
                ))}
              </ul>
            )}
            <MyLeaveChip />
          </div>
        </div>
        <DayPicker date={date} today={today} onChange={(d) => setParams(d === today ? {} : { date: d }, { replace: true })} />
      </header>

      {can("calendar.view") && <SpecialDayToday date={date} today={isToday} />}

      {me.error && !t && <Card className="px-5 py-4 text-sm font-semibold text-foreground-muted">{getApiError(me.error)?.message ?? "Could not load your details."}</Card>}

      {inBar ? createPortal(<TeacherSearch classes={classes} compact />, inBar) : <TeacherSearch classes={classes} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MyAttendanceTile date={date} today={today} />
        <Stat
          icon={<BookOpen className="size-[18px]" />}
          iconClass="bg-primary-soft text-primary"
          label="Periods"
          value={count ? String(count.busy) : null}
          hint={periods?.holiday ? "Holiday" : count ? `${count.free} free` : undefined}
          bar={periodParts.length > 0 && <Segments parts={periodParts} />}
          href={seesPeriods ? "/class-timetable" : null}
        />
        {held.length > 0 ? (
          <Stat
            icon={<Users className="size-[18px]" />}
            iconClass="bg-success-soft text-success"
            label="Class attendance"
            value={classDay && !instead ? outOf(classDay.counts.present + classDay.counts.late + classDay.counts.half_day, classDay.total) : null}
            hint={future ? "Not yet" : !classDay ? undefined : (instead ?? `${classDay.counts.absent} absent · ${classDay.counts.leave} on leave`)}
            bar={
              classDay &&
              !instead &&
              classDay.total > 0 && (
                <Segments
                  parts={[
                    { size: classDay.counts.present, tone: "bg-success" },
                    { size: classDay.counts.late, tone: "bg-orange" },
                    { size: classDay.counts.half_day, tone: "bg-half" },
                    { size: classDay.counts.absent, tone: "bg-danger" },
                    { size: classDay.counts.leave, tone: "bg-sky" },
                  ]}
                />
              )
            }
            href={isToday ? `/class-attendance?class=${unitKeyOf(held[0])}` : null}
          />
        ) : (
          <Stat
            icon={<School className="size-[18px]" />}
            iconClass="bg-info-soft text-info"
            label="Classes"
            value={periods ? String(taughtToday.length) : null}
            hint={taughtToday.length > 0 ? taughtToday.join(", ") : "On this day"}
            href="/my-class"
          />
        )}
        <Stat
          icon={<NotebookPen className="size-[18px]" />}
          iconClass="bg-warning-soft text-warning"
          label="Class work"
          value={work ? outOf(work.done, work.due) : null}
          hint={future ? "Not yet" : !work ? undefined : work.due === 0 ? "None on this day" : work.done === work.due ? "All written" : `${work.due - work.done} to write`}
          bar={work && work.due > 0 && <Segments parts={Array.from({ length: work.due }, (_, i) => ({ size: 1, tone: i < work.done ? "bg-success" : "bg-border" }))} />}
          href={seesDiary ? `/class-diary${isToday || future ? "" : `?date=${date}`}` : null}
        />
      </div>

      {isToday && can("exams.view") && <OralsToday />}

      {seesPeriods && (
        <DayPeriods
          date={date}
          today={today}
          day={periods}
          loading={!periods && day.isFetching}
          error={day.error ? (getApiError(day.error)?.message ?? null) : null}
          diary={items}
          canWrite={!future && can("classwork.manage")}
        />
      )}

      {/* A card that has nothing to say draws nothing, so the others close up; with nothing at the side, the left takes the whole width. */}
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2 lg:[&:has(+div:empty)]:col-span-3">
          {posts && can("leaves.view") && <LeavesWaiting />}
          {held.map((c) => (
            <ClassDay key={unitKeyOf(c)} item={c} date={date} today={today} />
          ))}
          <MyClasses compact />
          {/* The rooms they watch in an exam (2026-11-27): nothing when they have none. */}
          <MyExamDuties />
        </div>
        <div className="min-w-0 space-y-4 empty:hidden">
          <MyLeaveCard />
          {/* A class teacher, Mother teacher or helper: who of their class's teachers is away (2026-12-03). It is about today and ahead. */}
          {user.holdsClass && isToday && <ClassTeachersAway />}
          {can("calendar.view") && <ComingUp date={date} />}
        </div>
      </div>
    </div>
  );
}
