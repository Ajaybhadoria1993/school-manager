import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { BellRing, BookOpenText, CalendarOff, ChevronsDownUp, ChevronsUpDown, CircleAlert, NotebookPen, UserX, UsersRound } from "lucide-react";
import { AwayBadge } from "../../components/classwork/DayDiaryTable";
import { StatTile } from "../../components/dashboard/school/StatTile";
import { ClassSyllabus } from "../../components/progress/ClassSyllabus";
import { ClassTargets } from "../../components/progress/ClassTargets";
import { RemindTeacher } from "../../components/progress/RemindTeacher";
import { ReminderDialog } from "../../components/progress/ReminderDialog";
import { TeacherDayRows } from "../../components/progress/TeacherDayRows";
import { StudentAvatar } from "../../components/students/StudentAvatar";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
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
import type { DayDiaryItem, DiaryPart } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { canOnSchool } from "../../utils/permissions";
import { classKey, halfState, owedLines, reportKey, subjectKey, writerOf } from "../../utils/teachingProgress";
import { todayInIndia } from "../../utils/students";

const PER_PAGE = 10;
/** The group of the subjects that have no teacher: it stands last. */
const NOBODY = "none";

const STATUSES = [
  { value: "written", label: "CW and HW given" },
  { value: "onlycw", label: "Only CW given" },
  { value: "onlyhw", label: "Only HW given" },
  { value: "missing", label: "Not given" },
  { value: "notyet", label: "Not yet" },
];

const has = (i: DayDiaryItem, part: DiaryPart) => halfState(i, part) === "given";
/** Which of the Status choices a subject is; "" for one that is none of them (its teacher was away). */
function statusOf(i: DayDiaryItem): string {
  if (has(i, "taught")) return has(i, "homework") ? "written" : "onlycw";
  if (has(i, "homework")) return "onlyhw";
  const state = halfState(i, "taught");
  return state === "missing" || state === "notyet" ? state : "";
}
const gave = (i: DayDiaryItem) => has(i, "taught") || has(i, "homework");
/** The row's own teacher gave something, not only the other teacher of the subject. */
const wroteOwn = (i: DayDiaryItem) => (["taught", "homework"] as const).some((part) => has(i, part) && !writerOf(i, part));
/** How many class subjects: one that two teachers take has one diary, so it counts once. */
const subjects = (items: DayDiaryItem[]) => new Set(items.map(subjectKey)).size;

/** "CW 1 of 2" beside a teacher's name: green when all are given, amber when one is missing. */
function HalfBadge({ word, part, items }: { word: string; part: DiaryPart; items: DayDiaryItem[] }) {
  const given = items.filter((i) => has(i, part)).length;
  const tone = given === items.length ? "success" : items.some((i) => halfState(i, part) === "missing") ? "warning" : "neutral";
  return <Badge tone={tone}>{`${word} ${given} of ${items.length}`}</Badge>;
}

/**
 * Teacher Daily Report (`/teacher-activity`, docs/teaching-progress.md): the school's day, teacher by teacher: what each taught in which
 * class, the homework, and what is not written yet. One read of the day; the filters narrow it here. The day, the filters and the page are
 * kept in the address. The school also sets the daily **Reminder** to teachers who have not written the diary, and can **Remind** one of them now.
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

  /** The class picked in Syllabus or Targets: a teacher chosen for the day's report may not take it, so that choice goes. */
  const changeClass = (patch: Record<string, string>) => change("class" in patch ? { teacher: "", ...patch } : patch);

  /** The day's subjects: the ones the timetable has, and any written outside it. */
  const ofDay = (i: DayDiaryItem) => i.due || !!i.entry;
  const rows = data?.items.filter(ofDay) ?? [];
  const teacherOf = (i: DayDiaryItem) => i.teacherId ?? NOBODY;
  const nameOf = (i: DayDiaryItem) => i.teacherName ?? "No teacher";
  const byTeacher = (i: DayDiaryItem) => !teacher || teacherOf(i) === teacher;
  const byClass = (i: DayDiaryItem) => !ofClass || classKey(i) === ofClass;
  const narrowed = rows.filter((i) => byTeacher(i) && byClass(i));
  // The figures are of the teacher and the class chosen, like the cards under them.
  const everyone = new Set(narrowed.filter((i) => i.teacherId).map(teacherOf));
  const wrote = new Set(narrowed.filter((i) => i.teacherId && wroteOwn(i)).map(teacherOf));
  const given = (part: DiaryPart) => `${subjects(narrowed.filter((i) => has(i, part)))} of ${subjects(narrowed)}`;
  const matches = (i: DayDiaryItem) => !status || statusOf(i) === status;
  const groups = [...new Map(narrowed.filter(matches).map((i) => [teacherOf(i), i])).values()]
    // Who has written stands first (that is what the day is opened for), then the rest by name; subjects with no teacher last.
    .sort((a, b) => Number(teacherOf(a) === NOBODY) - Number(teacherOf(b) === NOBODY) || Number(wrote.has(teacherOf(b))) - Number(wrote.has(teacherOf(a))) || nameOf(a).localeCompare(nameOf(b)))
    .map((first) => {
      const all = narrowed.filter((i) => teacherOf(i) === teacherOf(first));
      const shown = all.filter(matches).sort((a, b) => (a.times[0]?.start ?? "99:99").localeCompare(b.times[0]?.start ?? "99:99"));
      // A reminder is of the teacher's whole day, whatever class is chosen in the filter.
      const owed = owedLines(rows.filter((i) => teacherOf(i) === teacherOf(first)));
      return { id: teacherOf(first), name: nameOf(first), away: first.teacherAway, all, shown, owed };
    });
  const pages = Math.max(1, Math.ceil(groups.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(params.get("page"))) || 1));
  const onPage = groups.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  /** The subjects opened to read, of this day only: another day starts closed. "Open all" is of the teachers on this page. */
  const [reading, setReading] = useState<{ date: string; keys: ReadonlySet<string> }>({ date, keys: new Set() });
  const opened: ReadonlySet<string> = reading.date === date ? reading.keys : new Set();
  const readable = onPage.flatMap((g) => g.shown.filter(gave).map(reportKey));
  const allOpen = readable.every((key) => opened.has(key));
  const toggle = (key: string) => {
    const keys = new Set(opened);
    if (!keys.delete(key)) keys.add(key);
    setReading({ date, keys });
  };

  /**
   * The two lists follow each other (2026-12-30, the owner): with a teacher chosen, only the classes they take; with a class chosen, only the
   * teachers who take it. What is chosen stays listed on a day it is not on, so the box still says it.
   */
  const options = (key: (i: DayDiaryItem) => string, label: (i: DayDiaryItem) => string, chosen: string, fits: (i: DayDiaryItem) => boolean) =>
    [...new Map((data?.items ?? []).filter((i) => (ofDay(i) && fits(i)) || key(i) === chosen).map((i) => [key(i), label(i)])).entries()].map(([value, text]) => ({ value, label: text }));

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
        <ClassSyllabus ofClass={ofClass} onChange={changeClass} />
      ) : view === "targets" ? (
        <ClassTargets ofClass={ofClass} onChange={changeClass} />
      ) : (
        <>
          <div role="search" aria-label="Filters" className="flex flex-wrap items-center gap-2.5">
            <Field id="activity-day" label="Date" quiet hideLabel className="w-full sm:w-auto">
              <DayStepper id="activity-day" label="Date" value={date} onChange={(d) => change({ date: d === last ? "" : d })} max={last} jump={viewing ? undefined : { label: "Today", value: today }} />
            </Field>
            <div className="w-full sm:w-48">
              <FilterSelect id="activity-teacher" name="Teacher" all="All teachers" value={teacher} options={options(teacherOf, nameOf, teacher, byClass).sort((a, b) => a.label.localeCompare(b.label))} onChange={(v) => change({ teacher: v })} />
            </div>
            <div className="w-full sm:w-44">
              <FilterSelect id="activity-class" name="Class" all="All classes" value={ofClass} options={options(classKey, (i) => i.classLabel, ofClass, byTeacher)} onChange={(v) => change({ class: v })} />
            </div>
            <div className="w-full sm:w-44">
              <FilterSelect id="activity-status" name="Status" all="Given or not" value={status} options={STATUSES} onChange={(v) => change({ status: v })} />
            </div>
            {readable.length > 0 && (
              <Button variant="outline" className="w-full sm:ml-auto sm:w-auto" onClick={() => setReading({ date, keys: new Set(allOpen ? [] : readable) })}>
                {allOpen ? <ChevronsDownUp className="size-4" aria-hidden /> : <ChevronsUpDown className="size-4" aria-hidden />}
                {allOpen ? "Close all" : "Open all"}
              </Button>
            )}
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
              <section aria-label="About this day" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                <StatTile label="Teachers who wrote" value={`${wrote.size} of ${everyone.size}`} icon={UsersRound} tone="primary" />
                <StatTile label="Class work given" value={given("taught")} icon={NotebookPen} tone="success" />
                <StatTile label="Homework given" value={given("homework")} icon={BookOpenText} tone="success" />
                <StatTile label="Not given" value={subjects(narrowed.filter((i) => statusOf(i) === "missing"))} icon={CircleAlert} tone="warning" />
                <StatTile label="Away" value={subjects(narrowed.filter((i) => !gave(i) && i.teacherAway))} icon={UserX} tone="info" />
              </section>
              {groups.length === 0 ? (
                <Card className="px-5 py-10 text-center text-sm text-foreground-muted">{rows.length === 0 ? "No class work for this day" : "Nothing matches these filters"}</Card>
              ) : (
                onPage.map((g) => (
                  <section key={g.id} aria-label={`Teacher ${g.name}`} className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <StudentAvatar name={g.name} seed={g.id} size="sm" />
                        <h2 className="text-section-heading">{g.name}</h2>
                        <AwayBadge away={g.away} />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <HalfBadge word="CW" part="taught" items={g.all} />
                        <HalfBadge word="HW" part="homework" items={g.all} />
                        {setsReminder && g.id !== NOBODY && g.owed.length > 0 && <RemindTeacher key={date} teacherId={g.id} name={g.name} date={date} owed={g.owed} />}
                      </div>
                    </div>
                    <TeacherDayRows label={`Class work of ${g.name}`} items={g.shown} date={date} opened={opened} onToggle={toggle} />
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
