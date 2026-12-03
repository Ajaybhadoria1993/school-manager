import { useSearchParams } from "react-router";
import { AttendancePanel } from "../../components/classwork/AttendancePanel";
import { ClassTeachersDay } from "../../components/classwork/ClassTeachersDay";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Card } from "../../components/ui/Card";
import { PageTabs } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { useGetMyClassesQuery } from "../../redux/api/classroomApi";
import type { MyClass } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { todayInIndia } from "../../utils/students";

const keyOf = (c: MyClass) => `${c.classId}:${c.sectionId ?? ""}`;

/**
 * Attendance (`/class-attendance`, 2026-12-03): the day's attendance of a teacher's own class, for its class teacher, Mother teacher or
 * helper teacher (and the class whose attendance they were given today). A class they only teach a subject in is not here, nor one whose
 * post may not see its attendance. Tabs choose when there is more than one. A class they hold a post in has a second view, Teachers: when
 * the class's teachers came.
 */
export default function ClassAttendancePage() {
  const [params, setParams] = useSearchParams();
  const res = useGetMyClassesQuery(undefined, { refetchOnMountOrArgChange: true });
  const classes = res.data?.data.items.filter((c) => (c.isClassTeacher || c.isHelper || c.coversToday) && c.attendance !== "none");
  const open = classes?.find((c) => keyOf(c) === params.get("class")) ?? classes?.[0];
  // Given for today only (its class teacher is away): that day and no other.
  const coversOnly = !!open && !open.isClassTeacher && !open.isHelper && !!open.coversToday;
  // The class's teachers are for its own teacher, not for one who was only given today's attendance.
  const holds = !!open && !coversOnly;
  const view = holds && params.get("view") === "teachers" ? "teachers" : "students";
  const go = (classKey: string | null, to: string) => setParams({ ...(classKey ? { class: classKey } : {}), ...(to === "teachers" ? { view: to } : {}) }, { replace: true });

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Attendance" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {res.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !open || !classes ? (
        <Card className="px-5 py-10 text-center text-sm text-foreground-muted">{res.error ? (getApiError(res.error)?.message ?? "Could not load your class.") : "No class is given to you yet"}</Card>
      ) : (
        <>
          {classes.length > 1 && (
            <PageTabs label="My classes" tabs={classes.map((c) => ({ id: keyOf(c), label: c.label }))} value={keyOf(open)} onChange={(id) => go(id, view)} />
          )}
          {holds && (
            <PageTabs
              label="Attendance views"
              tabs={[
                { id: "students", label: "Students" },
                { id: "teachers", label: "Teachers" },
              ]}
              value={view}
              onChange={(id) => go(params.get("class"), id)}
            />
          )}
          {/* Kept while the other view is shown: marks made and not saved yet are not lost by looking at the teachers. */}
          <div hidden={view !== "students"}>
            <AttendancePanel key={keyOf(open)} classId={open.classId} sectionId={open.sectionId} title={open.label} canMark={!open.attendance || !!open.coversToday} {...(coversOnly ? { date: todayInIndia() } : {})} />
          </div>
          {view === "teachers" && <ClassTeachersDay key={keyOf(open)} classId={open.classId} sectionId={open.sectionId} />}
        </>
      )}
    </div>
  );
}
