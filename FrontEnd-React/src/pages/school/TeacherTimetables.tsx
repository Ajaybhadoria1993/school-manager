import { clock12 } from "../../utils/clock";
import { useState } from "react";
import { Link } from "react-router";
import { Search } from "lucide-react";
import { DAY_NAMES } from "../../constants/timetable";
import { useGetTeacherWeekQuery, useGetTeachersQuery } from "../../redux/api/timetableApi";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Skeleton } from "../../components/ui/Skeleton";

/** One teacher's week: every lesson by day, with the class, the subject and the hours. */
function TeacherWeek({ teacherId }: { teacherId: string }) {
  const res = useGetTeacherWeekQuery(teacherId);
  const week = res.currentData?.data;
  if (res.error && !week) return <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load this teacher's week."}</p>;
  if (!week) return <Skeleton className="h-48 rounded-2xl" aria-busy="true" />;
  const { teacher } = week;
  // Monday to Saturday always; Sunday only when someone has a lesson then.
  const days = [1, 2, 3, 4, 5, 6, ...(week.lessons.some((l) => l.day === 7) ? [7] : [])];
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-foreground">
        {teacher.name}: {week.week} period{week.week === 1 ? "" : "s"} this week
        {!teacher.isActive && " (has left)"}
      </p>
      {/* One row of days (2026-12-24, owner): with 56rem of room Monday to Saturday (and Sunday when it has a lesson) sit side by side; a narrower page folds them into 2 or 3 columns. */}
      <div className="@container">
      <div className="grid gap-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:auto-cols-fr @5xl:grid-flow-col @5xl:grid-cols-none" aria-label={`The week of ${teacher.name}`}>
        {days.map((day) => {
          const lessons = week.lessons.filter((l) => l.day === day);
          const off = teacher.offDays.includes(day);
          return (
            <Card key={day} className={cn("space-y-2 p-3", off && "bg-surface-muted")}>
              <h2 className="flex items-center justify-between text-sm font-bold text-foreground">
                {DAY_NAMES[day]}
                <span className="text-xs font-semibold text-foreground-muted">{lessons.length}</span>
              </h2>
              {off ? (
                <p className="text-xs text-foreground-muted">Does not come</p>
              ) : lessons.length === 0 ? (
                <p className="text-xs text-foreground-muted">Free</p>
              ) : (
                <ul className="space-y-1.5">
                  {lessons.map((l) => (
                    <li key={`${l.classId}:${l.sectionId}:${l.day}:${l.period}`} className="rounded-lg border border-border bg-surface px-2 py-1.5 text-xs">
                      <p className="font-bold text-foreground">
                        {clock12(l.start)} to {clock12(l.end)}
                      </p>
                      <p className="text-foreground">
                        {l.label} · {l.subjectName}
                      </p>
                      {l.room && <p className="text-foreground-muted">{l.room}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          );
        })}
      </div>
      </div>
      {week.teaches.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="What they teach">
          {week.teaches.map((t) => (
            <li key={`${t.classId}:${t.sectionId}:${t.subjectId}`}>
              <Badge tone="primary">
                {t.label} · {t.subjectName}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-foreground-muted">
        The same week, to print, is on the teacher's own page: <Link to={`/school/timetable/teacher/${teacherId}`} className="font-semibold text-primary-deep underline">open it</Link>.
      </p>
    </div>
  );
}

/**
 * Timetable > Teacher timetable (`/school/teacher-timetable`, 2026-12-07, the reception's): type a teacher's name, choose them, and every class
 * they teach and at what time is below, day by day.
 */
export default function TeacherTimetablesPage() {
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const words = typed.trim();
  const res = useGetTeachersQuery({ status: "active", ...(words ? { search: words } : {}) });
  const teachers = res.data?.data.items ?? [];

  return (
    <div className="space-y-5">
      <StudentFormHeader title="Teacher timetable" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
        <Input aria-label="Search a teacher" placeholder="Type the teacher's name" className="pl-9" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </div>
      {res.isLoading ? (
        <Skeleton className="h-16 rounded-2xl" aria-busy="true" />
      ) : teachers.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface px-4 py-8 text-center text-sm text-foreground-muted">{words ? "No teacher has this name." : "No teacher yet."}</p>
      ) : (
        <ul className="flex gap-2 overflow-x-auto p-1 pb-2" aria-label="Teachers">
          {teachers.map((t) => (
            <li key={t.id} className="shrink-0">
              <button
                type="button"
                aria-pressed={chosen === t.id}
                onClick={() => setChosen(t.id)}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
                  chosen === t.id ? "border-primary bg-primary text-white" : "border-border bg-surface text-foreground hover:bg-surface-muted"
                )}
              >
                {t.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {chosen ? <TeacherWeek teacherId={chosen} /> : teachers.length > 0 && <p className="text-sm text-foreground-muted">Choose a teacher to see their classes and the hours.</p>}
    </div>
  );
}
