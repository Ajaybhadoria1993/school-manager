import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { BookOpen, NotebookPen, School, Users } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useCan } from "../../hooks/useCan";
import { useClassDay } from "../../hooks/useClassDay";
import { useGetDayDiaryQuery, useGetMyClassesQuery } from "../../redux/api/classroomApi";
import { useGetMyDayQuery, useGetMyTeacherQuery } from "../../redux/api/timetableApi";
import type { MyClass } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { held as heldLessons, noNumbers, periodCount, seesAttendanceOf, unitKeyOf, written } from "../../utils/teacherDay";
import { givenThisYear } from "../../utils/teacherLoad";
import { todayInIndia } from "../../utils/students";
import { Card } from "../ui/Card";
import { ClassTeachersAway } from "./ClassTeachersAway";
import { MyClasses } from "./MyClasses";
import { MyExamDuties } from "./MyExamDuties";
import { MetricCard } from "./school/MetricCard";
import { ClassDay } from "./teacher/ClassDay";
import { ComingUp, LeavesWaiting, SpecialDayToday } from "./teacher/ComingUp";
import { DayPeriods } from "./teacher/DayPeriods";
import { DayPicker } from "./teacher/DayPicker";
import { MyAttendanceTile } from "./teacher/MyAttendanceTile";
import { TeacherSearch } from "./teacher/TeacherSearch";

const NO_CLASSES: MyClass[] = [];
const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`));

/**
 * The home of a signed-in teacher (2026-12-03, user: "details faili hui hain, important data dikhao, date filter arrows ke saath, search"):
 * a greeting with their post in one line, the day with arrows, a search over their students and classes, the day's four figures, then the
 * day's periods across the page (small cards), and under them their class (who is absent, leave waiting), their classes and what is coming. The day is kept in the address. It does
 * not show the school's setup, numbers or shortcuts: those are for the people who run the school.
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

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <h1 className="text-page-heading">
            {greeting}, {user.name.split(" ")[0]}
          </h1>
          {about && <p className="mt-0.5 text-sm text-foreground-muted">{about}</p>}
        </div>
        <DayPicker date={date} today={today} onChange={(d) => setParams(d === today ? {} : { date: d }, { replace: true })} />
      </header>

      {can("calendar.view") && <SpecialDayToday date={date} today={isToday} />}

      {me.error && !t && <Card className="px-5 py-4 text-sm font-semibold text-foreground-muted">{getApiError(me.error)?.message ?? "Could not load your details."}</Card>}

      <TeacherSearch classes={classes} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MyAttendanceTile date={date} today={today} />
        <MetricCard
          icon={<BookOpen className="size-[18px]" />}
          iconClass="bg-primary-soft text-primary"
          label="Periods"
          value={count ? String(count.busy) : null}
          hint={periods?.holiday ? "Holiday" : count ? `${count.free} free` : undefined}
          href={seesPeriods ? "/class-timetable" : null}
        />
        {held.length > 0 ? (
          <MetricCard
            icon={<Users className="size-[18px]" />}
            iconClass="bg-info-soft text-info"
            label="Class attendance"
            value={classDay && !instead ? `${classDay.counts.present + classDay.counts.late}/${classDay.total}` : null}
            hint={future ? "Not yet" : !classDay ? undefined : (instead ?? `${classDay.counts.absent} absent · ${classDay.counts.leave} on leave`)}
            href={isToday ? `/class-attendance?class=${unitKeyOf(held[0])}` : null}
          />
        ) : (
          <MetricCard
            icon={<School className="size-[18px]" />}
            iconClass="bg-info-soft text-info"
            label="Classes"
            value={periods ? String(taughtToday.length) : null}
            hint={taughtToday.length > 0 ? taughtToday.join(", ") : "On this day"}
            href="/my-class"
          />
        )}
        <MetricCard
          icon={<NotebookPen className="size-[18px]" />}
          iconClass="bg-warning-soft text-warning"
          label="Class work"
          value={work ? `${work.done}/${work.due}` : null}
          hint={future ? "Not yet" : !work ? undefined : work.due === 0 ? "None on this day" : work.done === work.due ? "All written" : `${work.due - work.done} to write`}
          href={seesDiary ? `/class-diary${isToday || future ? "" : `?date=${date}`}` : null}
        />
      </div>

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

      {/* A card that has nothing to say draws nothing, so the others close up. */}
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {((posts && can("leaves.view")) || held.length > 0) && (
          <div className="min-w-0 space-y-4">
            {posts && can("leaves.view") && <LeavesWaiting />}
            {held.map((c) => (
              <ClassDay key={unitKeyOf(c)} item={c} date={date} today={today} />
            ))}
          </div>
        )}
        <MyClasses compact />
        {/* A class teacher, Mother teacher or helper: who of their class's teachers is away (2026-12-03). It is about today and ahead. */}
        {user.holdsClass && isToday && <ClassTeachersAway />}
        {/* The rooms they watch in an exam (2026-11-27): nothing when they have none. */}
        <MyExamDuties />
        {can("calendar.view") && <ComingUp date={date} />}
      </div>
    </div>
  );
}
