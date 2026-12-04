import { useState } from "react";
import { useSearchParams } from "react-router";
import { Mars, Search, Users, Venus } from "lucide-react";
import { ClassTitleCard } from "../../components/classwork/ClassTitleCard";
import { MyClassCame } from "../../components/classwork/MyClassCame";
import { MyStudentWindow } from "../../components/classwork/MyStudentWindow";
import { KpiCard } from "../../components/dashboard/school/KpiCard";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentTable } from "../../components/students/StudentTable";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { POST_WORDS } from "../../constants/classPosts";
import { useGetMyClassRosterQuery } from "../../redux/api/classroomApi";
import type { MyClassRef, StudentRow } from "../../types";
import { getApiError } from "../../utils/apiErrors";

const keyOf = (c: Pick<MyClassRef, "classId" | "sectionId">) => `${c.classId}:${c.sectionId ?? ""}`;
const unitOf = (key: string) => {
  const [classId, sectionId] = key.split(":");
  return { classId, sectionId: sectionId || null };
};
const share = (part: number, whole: number) => (whole === 0 ? "No student yet" : `${Math.round((part / whole) * 100)}% of the class`);

/**
 * My class (`/my-class`, 2026-12-03), every teacher's: every class they hold a post in (class teacher, Mother teacher, helper) or teach a
 * subject in, chosen from one filter (their own class first). Of the chosen one: its students in the same table as the school's Students
 * page (a row opens that student's details; only a post holder sees phones, address and health notes), and who came on any day, to look at.
 * One request for what is shown; a student's window and the Attendance tab make their own.
 */
export default function MyClassPage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get("class");
  const view = params.get("view") === "attendance" ? "attendance" : "students";
  const [find, setFind] = useState("");
  const [viewing, setViewing] = useState<StudentRow | null>(null);
  const res = useGetMyClassRosterQuery(asked ? unitOf(asked) : undefined, { refetchOnMountOrArgChange: true });
  // The list of classes stays while another one is being read; the class itself is only ever the one asked for.
  const classes = res.data?.data.classes;
  const open = res.currentData?.data.open;

  const go = (next: { class?: string | null; view?: string }) => {
    const to = { class: next.class !== undefined ? next.class : asked, view: next.view ?? view };
    setParams({ ...(to.class ? { class: to.class } : {}), ...(to.view === "attendance" ? { view: to.view } : {}) }, { replace: true });
  };

  const students = open?.students ?? [];
  // `student` in the address (a result of the search on the teacher's home): that child's window is open.
  const named = params.get("student");
  const shownWindow = viewing ?? (named ? (students.find((s) => s.id === named) ?? null) : null);
  const closeWindow = () => {
    setViewing(null);
    if (named) go({});
  };
  const word = find.trim().toLowerCase();
  const shown = students.filter((s) => !word || s.name.toLowerCase().includes(word) || s.admissionNumber.toLowerCase().includes(word) || String(s.place?.rollNumber ?? "") === word);
  const boys = students.filter((s) => s.gender === "Male").length;
  const girls = students.filter((s) => s.gender === "Female").length;

  return (
    <div className="space-y-6">
      <StudentFormHeader title="My class" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {res.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : res.error && !open ? (
        <Card className="px-5 py-10 text-center text-sm text-foreground-muted">{getApiError(res.error)?.message ?? "Could not load your class."}</Card>
      ) : classes && classes.length === 0 ? (
        <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No class is given to you yet</Card>
      ) : (
        <>
          {classes && classes.length > 1 && (
            <div className="w-full sm:w-80">
              <Select
                aria-label="Choose a class"
                value={asked ?? (open ? keyOf(open) : "")}
                onChange={(key) => {
                  setFind("");
                  go({ class: key });
                }}
                options={classes.map((c) => ({ value: keyOf(c), label: c.post ? `${c.label} · ${POST_WORDS[c.post]}` : c.label }))}
              />
            </div>
          )}
          {!open ? (
            <Skeleton className="h-64 rounded-2xl" />
          ) : (
            <>
              <ClassTitleCard label={open.label} classTeacher={open.classTeacher} helper={open.helper} motherWay={!!open.motherWay || open.post === "mother_teacher"} subjects={open.subjects} />
              <PageTabs
                label="My class views"
                tabs={[
                  { id: "students", label: "Students" },
                  { id: "attendance", label: "Attendance" },
                ]}
                value={view}
                onChange={(id) => go({ view: id })}
              />
              {view === "attendance" ? (
                <MyClassCame key={keyOf(open)} classId={open.classId} sectionId={open.sectionId} canTake={!!open.takesAttendance} />
              ) : (
                <>
                  <section aria-label="My class at a glance" className="grid gap-4 sm:grid-cols-3">
                    <KpiCard label="Students" value={students.length} hint={open.label} icon={Users} tone="primary" index={0} />
                    <KpiCard label="Boys" value={boys} hint={share(boys, students.length)} icon={Mars} tone="info" index={1} />
                    <KpiCard label="Girls" value={girls} hint={share(girls, students.length)} icon={Venus} tone="warning" index={2} />
                  </section>

                  {students.length === 0 ? (
                    <Card className="px-5 py-8 text-center text-sm text-foreground-muted">No student is in this class yet</Card>
                  ) : (
                    <>
                      <div className="w-full sm:w-80">
                        <Input aria-label="Search my class" icon={Search} placeholder="Search by name or admission number" maxLength={60} value={find} onChange={(e) => setFind(e.target.value)} />
                      </div>
                      {shown.length === 0 ? <Card className="px-5 py-8 text-center text-sm text-foreground-muted">Nobody matches</Card> : <StudentTable students={shown} onOpen={setViewing} classLabel={open.label} />}
                    </>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      {shownWindow && open && <MyStudentWindow student={shownWindow} classLabel={open.label} onClose={closeWindow} />}
    </div>
  );
}
