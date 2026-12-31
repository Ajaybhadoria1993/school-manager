import { useSearchParams } from "react-router";
import { ClassSubjects } from "../../components/classwork/ClassSubjects";
import { ClassTitleCard } from "../../components/classwork/ClassTitleCard";
import { MyPeriods } from "../../components/classwork/MyPeriods";
import { TeachersAway } from "../../components/classwork/TeachersAway";
import { TodayLessons } from "../../components/classwork/TodayLessons";
import { ClassWeekView } from "../../components/schoolClass/ClassWeekView";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Card } from "../../components/ui/Card";
import { PageTabs } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { useAuth } from "../../hooks/useAuth";
import { useMinutesNow } from "../../hooks/useMinutesNow";
import { useGetTeachersAwayQuery } from "../../redux/api/classroomApi";
import { useGetMyClassTimetableQuery } from "../../redux/api/timetableApi";
import type { MyClassTimetable } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { periodNow } from "../../utils/timetable";

const keyOf = (c: MyClassTimetable) => `${c.classId}:${c.sectionId ?? ""}`;

/**
 * The class's week, for its class teacher, Mother teacher or helper: who is taking each period today, the week with its times, and every
 * subject with its teacher. Only a saved timetable is shown, as to every teacher. On top, who of the class's teachers is away. Tabs
 * choose when they have more than one class.
 */
function ClassWeekTab() {
  const [params, setParams] = useSearchParams();
  const res = useGetMyClassTimetableQuery(undefined, { refetchOnMountOrArgChange: true });
  const minutes = useMinutesNow();
  const away = useGetTeachersAwayQuery(undefined, { refetchOnMountOrArgChange: true }).data?.data.items;
  const classes = res.data?.data.items;
  const open = classes?.find((c) => keyOf(c) === params.get("class")) ?? classes?.[0];
  const today = open?.today ?? null;
  const awayHere = open ? away?.find((c) => c.classId === open.classId && c.sectionId === open.sectionId) : undefined;
  /** Today's absent teachers, to mark their periods. */
  const awayById = new Map((awayHere?.teachers ?? []).flatMap((t) => (t.today ? [[t.teacherId, t.today.status] as const] : [])));
  const exam = open?.examDays.find((e) => e.date === today?.date);

  return (
    <>
      {res.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !open || !classes ? (
        <Card className="px-5 py-10 text-center text-sm text-foreground-muted">{res.error ? (getApiError(res.error)?.message ?? "Could not load your class.") : "No class is given to you yet"}</Card>
      ) : (
        <>
          {classes.length > 1 && (
            <PageTabs label="My classes" tabs={classes.map((c) => ({ id: keyOf(c), label: c.label }))} value={keyOf(open)} onChange={(id) => setParams({ view: "class", class: id }, { replace: true })} />
          )}
          <ClassTitleCard label={open.label} classTeacher={open.classTeacher} helper={open.helper} motherWay={open.motherWay} />
          {awayHere && <TeachersAway classes={[awayHere]} />}
          {!open.week || !today ? (
            <Card className="px-5 py-10 text-center text-sm text-foreground-muted">{`The school has not made the timetable of ${open.label} yet`}</Card>
          ) : (
            <>
              <TodayLessons today={today} exam={exam} minutes={minutes} away={awayById} />
              <section aria-label="Week" className="space-y-3">
                <h2 className="text-section-heading">{`This week · ${open.label}`}</h2>
                <ClassWeekView view={open.week} label={open.label} examDays={open.examDays} weekFrom={open.weekFrom} leaves={open.leaves} now={today.off ? undefined : { day: today.day, period: periodNow(today, minutes) }} />
              </section>
              <ClassSubjects subjects={open.subjects} />
            </>
          )}
        </>
      )}
    </>
  );
}

/**
 * Time table (`/class-timetable`, 2026-12-03), every teacher's who may see timetables: their own periods (which class, when, and where they
 * are free). A class teacher, Mother teacher or helper has a second tab with their class's timetable; only the tab shown reads anything.
 */
export default function ClassTimetablePage() {
  const { user } = useAuth();
  const holds = !!user?.holdsClass;
  const [params, setParams] = useSearchParams();
  const view = holds && params.get("view") === "class" ? "class" : "periods";
  return (
    <div className="space-y-6">
      <StudentFormHeader title="Time table" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {holds && (
        <PageTabs
          label="Time table views"
          tabs={[
            { id: "periods", label: "My periods" },
            { id: "class", label: "Class time table" },
          ]}
          value={view}
          onChange={(id) => setParams(id === "class" ? { view: id } : {}, { replace: true })}
        />
      )}
      {view === "class" ? <ClassWeekTab /> : <MyPeriods />}
    </div>
  );
}
