import { useState } from "react";
import { useSearchParams } from "react-router";
import { ClipboardCheck, Mars, Search, Users, Venus, type LucideIcon } from "lucide-react";
import { ClassTitleCard } from "../../components/classwork/ClassTitleCard";
import { MyClassCame } from "../../components/classwork/MyClassCame";
import { MyStudentWindow } from "../../components/classwork/MyStudentWindow";
import { STAT_FRAME, STAT_LINK, Segments } from "../../components/dashboard/teacher/StatCard";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentTable } from "../../components/students/StudentTable";
import { StudentSubjectsButton } from "../../components/subjects/StudentSubjectsButton";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { POST_WORDS } from "../../constants/classPosts";
import { useGetMyClassRosterQuery } from "../../redux/api/classroomApi";
import type { MyClassRef, StudentRow } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";

const keyOf = (c: Pick<MyClassRef, "classId" | "sectionId">) => `${c.classId}:${c.sectionId ?? ""}`;
const unitOf = (key: string) => {
  const [classId, sectionId] = key.split(":");
  return { classId, sectionId: sectionId || null };
};
const share = (part: number, whole: number) => (whole === 0 ? "No student yet" : `${Math.round((part / whole) * 100)}% of the class`);

type Who = "all" | "Male" | "Female";

/** One count of the class; pressing it shows only those in the list. The bar under it is their share of the class. */
function Count({ label, value, hint, icon: Icon, tile, bar, whole, on, onPick }: { label: string; value: number; hint: string; icon: LucideIcon; tile: string; bar: string; whole: number; on: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onPick} className={cn(STAT_FRAME, STAT_LINK, "cursor-pointer text-left", on && "border-primary! ring-1 ring-primary/30")}>
      <span className="flex w-full items-center gap-3">
        <span aria-hidden className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", tile)}>
          <Icon className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body-label">{label}</span>
          <span className="block text-2xl font-bold leading-tight text-foreground">{value}</span>
        </span>
        <span className="truncate text-caption-subtle">{hint}</span>
      </span>
      <span aria-hidden className="mt-3 block w-full rounded-full bg-surface-muted">
        <Segments
          parts={[
            { size: value, tone: bar },
            { size: Math.max(0, whole - value), tone: "bg-transparent" },
          ]}
          className="gap-0!"
        />
      </span>
    </button>
  );
}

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
  const [who, setWho] = useState<Who>("all");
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
  const shown = students.filter((s) => (who === "all" || s.gender === who) && (!word || s.name.toLowerCase().includes(word) || s.admissionNumber.toLowerCase().includes(word) || String(s.place?.rollNumber ?? "") === word));
  const boys = students.filter((s) => s.gender === "Male").length;
  const girls = students.filter((s) => s.gender === "Female").length;

  return (
    <div className="space-y-4">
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
                  setWho("all");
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
              <ClassTitleCard label={open.label} classTeacher={open.classTeacher} helper={open.helper} motherWay={!!open.motherWay || open.post === "mother_teacher"} subjects={open.subjects} rich />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <PageTabs
                  label="My class views"
                  variant="pill"
                  tabs={[
                    { id: "students", label: "Students", icon: Users },
                    { id: "attendance", label: "Attendance", icon: ClipboardCheck },
                  ]}
                  value={view}
                  onChange={(id) => go({ view: id })}
                />
                {/* The class teacher's (and helper's) classes: a subject teacher has no say in who takes what. */}
                {open.post && <StudentSubjectsButton classId={open.classId} sectionId={open.sectionId} label={open.label} />}
              </div>
              {view === "attendance" ? (
                <MyClassCame key={keyOf(open)} classId={open.classId} sectionId={open.sectionId} canTake={!!open.takesAttendance} />
              ) : (
                <>
                  <section aria-label="My class at a glance" className="grid gap-4 sm:grid-cols-3">
                    <Count label="Students" value={students.length} hint={open.label} icon={Users} tile="bg-primary-soft text-primary" bar="bg-primary" whole={students.length} on={who === "all"} onPick={() => setWho("all")} />
                    <Count label="Boys" value={boys} hint={share(boys, students.length)} icon={Mars} tile="bg-info-soft text-info" bar="bg-info" whole={students.length} on={who === "Male"} onPick={() => setWho("Male")} />
                    <Count label="Girls" value={girls} hint={share(girls, students.length)} icon={Venus} tile="bg-warning-soft text-warning" bar="bg-orange" whole={students.length} on={who === "Female"} onPick={() => setWho("Female")} />
                  </section>

                  {students.length === 0 ? (
                    <Card className="px-5 py-8 text-center text-sm text-foreground-muted">No student is in this class yet</Card>
                  ) : (
                    <StudentTable
                      students={shown}
                      onOpen={setViewing}
                      classLabel={open.label}
                      boxed
                      empty="Nobody matches"
                      toolbar={
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="w-full sm:w-96">
                            <Input aria-label="Search my class" icon={Search} placeholder="Search by name or admission number" maxLength={60} value={find} onChange={(e) => setFind(e.target.value)} />
                          </div>
                          <p aria-live="polite" className="text-sm text-foreground-muted">{`Showing ${shown.length} of ${students.length} students`}</p>
                        </div>
                      }
                    />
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
