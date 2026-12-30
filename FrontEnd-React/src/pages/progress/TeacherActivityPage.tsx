import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { BellRing, CalendarOff, CircleAlert, NotebookPen, UserX, UsersRound } from "lucide-react";
import { AwayBadge } from "../../components/classwork/DayDiaryTable";
import { StatTile } from "../../components/dashboard/school/StatTile";
import { ClassSyllabus } from "../../components/progress/ClassSyllabus";
import { ClassTargets } from "../../components/progress/ClassTargets";
import { ReminderDialog } from "../../components/progress/ReminderDialog";
import { TeacherDayRows } from "../../components/progress/TeacherDayRows";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DayStepper } from "../../components/ui/DayStepper";
import { Field } from "../../components/ui/Field";
import { FilterSelect } from "../../components/ui/FilterBar";
import { PageTabs } from "../../components/ui/PageTabs";
import { useResultModal } from "../../components/ui/ResultModal";
import { Skeleton } from "../../components/ui/Skeleton";
import { useAuth } from "../../hooks/useAuth";
import { useCan } from "../../hooks/useCan";
import { useYearView } from "../../hooks/useYearView";
import { useGetDayDiaryQuery } from "../../redux/api/classroomApi";
import type { DayDiaryItem } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { canOnSchool } from "../../utils/permissions";
import { classKey } from "../../utils/teachingProgress";
import { todayInIndia } from "../../utils/students";

const PER_PAGE = 10;
/** The group of the subjects that have no teacher: it stands last. */
const NOBODY = "none";

const STATUSES = [
  { value: "written", label: "Written" },
  { value: "missing", label: "Not written" },
  { value: "notyet", label: "Not yet" },
];

/**
 * Teacher Daily Report (`/teacher-activity`, docs/teaching-progress.md): the school's day, teacher by teacher: what each taught in which
 * class, the homework, and what is not written yet. One read of the day; the filters narrow it here. The day, the filters and the page are
 * kept in the address. The school also sets the **Reminder** to teachers who have not written the diary.
 */
export default function TeacherActivityPage() {
  const [params, setParams] = useSearchParams();
  const { viewing } = useYearView();
  const today = todayInIndia();
  // A year that is over is looked at up to its last day.
  const last = viewing && viewing.endDate < today ? viewing.endDate : today;
  const asked = params.get("date");
  const date = asked && asked <= last ? asked : last;
  const teacher = params.get("teacher") ?? "";
  const ofClass = params.get("class") ?? "";
  const status = params.get("status") ?? "";
  const asView = params.get("view");
  const view = asView === "syllabus" || asView === "targets" ? asView : "day";
  const res = useGetDayDiaryQuery({ view: "school", date }, { skip: view !== "day", refetchOnMountOrArgChange: true });
  const data = res.currentData?.data;
  const user = useAuth().user;
  const can = useCan();
  // The reminder is the school's own choice, or of the staff it was given to; a year that is over is only read.
  const setsReminder = canOnSchool(user, "progress.manage") && !viewing;
  const [reminding, setReminding] = useState(false);
  const result = useResultModal();

  /** Changes the address. Anything but the page itself starts again at the first page. */
  function change(patch: Record<string, string>) {
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        if (!("page" in patch)) out.delete("page");
        for (const [key, value] of Object.entries(patch)) {
          if (value) out.set(key, value);
          else out.delete(key);
        }
        return out;
      },
      { replace: true }
    );
  }

  /** The day's subjects: the ones the timetable has, and any written outside it. */
  const rows = data?.items.filter((i) => i.due || i.entry) ?? [];
  const teacherOf = (i: DayDiaryItem) => i.teacherId ?? NOBODY;
  const nameOf = (i: DayDiaryItem) => i.teacherName ?? "No teacher";
  const written = rows.filter((i) => i.entry).length;
  const everyone = new Set(rows.filter((i) => i.teacherId).map(teacherOf));
  const wrote = new Set(rows.filter((i) => i.teacherId && i.entry).map(teacherOf));

  const narrowed = rows.filter((i) => (!teacher || teacherOf(i) === teacher) && (!ofClass || classKey(i) === ofClass));
  const matches = (i: DayDiaryItem) => (status === "written" ? !!i.entry : status === "missing" ? !i.entry && i.over && !i.teacherAway : status === "notyet" ? !i.entry && !i.over : true);
  const groups = [...new Map(narrowed.filter(matches).map((i) => [teacherOf(i), i])).values()]
    // Who has written stands first (that is what the day is opened for), then the rest by name; subjects with no teacher last.
    .sort((a, b) => Number(teacherOf(a) === NOBODY) - Number(teacherOf(b) === NOBODY) || Number(wrote.has(teacherOf(b))) - Number(wrote.has(teacherOf(a))) || nameOf(a).localeCompare(nameOf(b)))
    .map((first) => {
      const all = narrowed.filter((i) => teacherOf(i) === teacherOf(first));
      const shown = all.filter(matches).sort((a, b) => (a.times[0]?.start ?? "99:99").localeCompare(b.times[0]?.start ?? "99:99"));
      return { id: teacherOf(first), name: nameOf(first), away: first.teacherAway, written: all.filter((i) => i.entry).length, total: all.length, shown };
    });
  const pages = Math.max(1, Math.ceil(groups.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(params.get("page"))) || 1));

  const options = (key: (i: DayDiaryItem) => string, label: (i: DayDiaryItem) => string) => [...new Map(rows.map((i) => [key(i), label(i)])).entries()].map(([value, text]) => ({ value, label: text }));

  return (
    <div className="space-y-5">
      <StudentFormHeader
        title="Teacher Daily Report"
        crumbs={[{ label: "Dashboard", to: "/dashboard" }]}
        actions={
          setsReminder ? (
            <Button variant="outline" onClick={() => setReminding(true)}>
              <BellRing className="size-4" aria-hidden />
              Reminder
            </Button>
          ) : undefined
        }
      />
      <PageTabs
        label="Report views"
        tabs={[
          { id: "day", label: "Daily report" },
          { id: "syllabus", label: "Syllabus" },
          { id: "targets", label: "Targets" },
        ]}
        value={view}
        // The teacher and class chosen stay; the written-or-not of a day means nothing for the syllabus or the targets.
        onChange={(id) => change({ view: id === "day" ? "" : id, status: "" })}
      />
      {view === "syllabus" ? (
        <ClassSyllabus ofClass={ofClass} onChange={change} />
      ) : view === "targets" ? (
        <ClassTargets ofClass={ofClass} onChange={change} />
      ) : (
        <>
          <div role="search" aria-label="Filters" className="flex flex-wrap items-center gap-2.5">
            <Field id="activity-day" label="Date" quiet hideLabel className="w-full sm:w-auto">
              <DayStepper id="activity-day" label="Date" value={date} onChange={(d) => change({ date: d === last ? "" : d })} max={last} jump={viewing ? undefined : { label: "Today", value: today }} />
            </Field>
            <div className="w-full sm:w-48">
              <FilterSelect id="activity-teacher" name="Teacher" all="All teachers" value={teacher} options={options(teacherOf, nameOf).sort((a, b) => a.label.localeCompare(b.label))} onChange={(v) => change({ teacher: v })} />
            </div>
            <div className="w-full sm:w-44">
              <FilterSelect id="activity-class" name="Class" all="All classes" value={ofClass} options={options(classKey, (i) => i.classLabel)} onChange={(v) => change({ class: v })} />
            </div>
            <div className="w-full sm:w-44">
              <FilterSelect id="activity-status" name="Status" all="Written or not" value={status} options={STATUSES} onChange={(v) => change({ status: v })} />
            </div>
          </div>

          {!data ? (
            res.isFetching ? (
              <Skeleton className="h-64 rounded-2xl" />
            ) : (
              <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the report."}</Card>
            )
          ) : data.items.length === 0 && !data.holiday ? (
            <Card className="space-y-3 px-5 py-10 text-center text-sm text-foreground-muted">
              <p>No subject is given to any class yet</p>
              {can("classes.manage") && (
                <Link to="/school-class" className="inline-block font-semibold text-primary hover:underline">
                  Assign subjects
                </Link>
              )}
            </Card>
          ) : (
            <>
              {data.holiday && (
                <Card className="flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground-muted">
                  <CalendarOff className="size-5" aria-hidden />
                  {`Holiday: ${data.holiday}`}
                </Card>
              )}
              <section aria-label="About this day" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile label="Teachers who wrote" value={`${wrote.size} of ${everyone.size}`} icon={UsersRound} tone="primary" />
                <StatTile label="Written" value={written} icon={NotebookPen} tone="success" />
                <StatTile label="Not written" value={rows.filter((i) => !i.entry && i.over && !i.teacherAway).length} icon={CircleAlert} tone="warning" />
                <StatTile label="Away" value={rows.filter((i) => !i.entry && i.teacherAway).length} icon={UserX} tone="info" />
              </section>
              {groups.length === 0 ? (
                <Card className="px-5 py-10 text-center text-sm text-foreground-muted">{rows.length === 0 ? "No class work for this day" : "Nothing matches these filters"}</Card>
              ) : (
                groups.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((g) => (
                  <section key={g.id} aria-label={`Teacher ${g.name}`} className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <h2 className="text-section-heading">{g.name}</h2>
                        <AwayBadge away={g.away} />
                      </div>
                      <p className="text-sm font-semibold text-foreground-muted">{`${g.written} of ${g.total} written`}</p>
                    </div>
                    <TeacherDayRows label={`Class work of ${g.name}`} items={g.shown} />
                  </section>
                ))
              )}
              {pages > 1 && (
                <nav aria-label="Pages" className="flex items-center justify-end gap-3">
                  <p className="text-sm text-foreground-muted">{`Page ${page} of ${pages}`}</p>
                  <Button variant="outline" size="sm" aria-label="Previous page" disabled={page <= 1} onClick={() => change({ page: String(page - 1) })}>
                    Previous
                  </Button>
                  <Button variant="outline" size="sm" aria-label="Next page" disabled={page >= pages} onClick={() => change({ page: String(page + 1) })}>
                    Next
                  </Button>
                </nav>
              )}
            </>
          )}
        </>
      )}
      {reminding && (
        <ReminderDialog
          onClose={() => setReminding(false)}
          onSaved={(words) => {
            setReminding(false);
            result.done("Reminder saved", words);
          }}
        />
      )}
      {result.modal}
    </div>
  );
}
