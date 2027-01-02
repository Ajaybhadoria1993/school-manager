import { useState } from "react";
import { useSearchParams } from "react-router";
import { WorkingDaysPill } from "./WorkingDaysPill";
import { CalendarX2, CircleHelp, Clock4, ClockAlert, Search, UserRoundCheck, UsersRound } from "lucide-react";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useGetTeachersAttendanceQuery } from "../../redux/api/attendanceApi";
import { useAddressSearch } from "../../hooks/useAddressSearch";
import { useYearView } from "../../hooks/useYearView";
import { getApiError } from "../../utils/apiErrors";
import { markedAbsent, markShares, todayStartRange } from "../../utils/attendance";
import { clock12 } from "../../utils/exams";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";
import type { TeacherSheetRow } from "../../types";
import { StatTile } from "../dashboard/school/StatTile";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { DateRangeControl } from "../ui/DateRangeControl";
import { Input } from "../ui/Input";
import { PickCards } from "../ui/PickCards";
import { Skeleton } from "../ui/Skeleton";
import { PrintButtons } from "../print/PrintButtons";
import { peopleSheet } from "../../utils/sheets/attendance";
import { PeopleSheetTable } from "./PeopleSheetTable";
import { usePeopleMarking } from "./usePeopleMarking";
import { useCan } from "../../hooks/useCan";
import { TeacherDaysDialog } from "./TeacherDaysDialog";

/**
 * Teacher attendance for the school (Attendance > Teacher, 2026-11-06). Nobody takes it: a teacher marks themselves present in the app and the
 * time is kept; one who has not by the time school ends is Absent. ONE line of controls (2026-11-22, asked for: "search bar aur filter, all teacher
 * ya class dalu to usi class ke teacher"): the days (an arrow, a box, an arrow, and the window "Select date range"; it opens on today), the search
 * (the server's, once the typing stops) and the Class (All classes, or a class: its class teachers and the teachers of its subjects). The four
 * counts are of the teachers asked for (the school, or the class), never of the search. The sheet (`PeopleSheetTable`); a teacher's name opens their
 * days with the log, where the school can change one. The sheet reads again by itself when a teacher marks (the live line). The days, the class
 * and the words are kept in the address.
 */
export function TeacherAttendance() {
  const [params, setParams] = useSearchParams();
  const can = useCan();
  const today = todayInIndia();
  const { viewing } = useYearView();
  const start = todayStartRange(today, viewing);
  const range = { from: params.get("from") ?? start.from, to: params.get("to") ?? start.to };
  const classes = useGetStructureQuery().data?.data.classes ?? [];
  const klass = classes.find((c) => c.id === params.get("class"));
  const { text, setText, search } = useAddressSearch();
  const res = useGetTeachersAttendanceQuery({ ...range, classId: klass?.id, search });
  // The class cards say, for one day, how many of each class's teachers have a mark, as a tag: Taken, Not taken or "3/6 taken" (2026-12-26, the owner).
  // Read from the sheet of every teacher: the very question of All classes with no search (shared); a class or a search asks it once more.
  const single = range.from === range.to;
  // P, A, L, H, Lv for one day, for whoever marks the teachers and the staff (2026-12-26).
  const marking = usePeopleMarking("teacher", single ? range.from : null);
  const everyone = useGetTeachersAttendanceQuery({ ...range, classId: undefined, search: "" }, { skip: !single }).data?.data;
  const shares = single ? markShares(everyone?.teachers, range.from, (row) => row.classIds ?? []) : new Map<string, { done: number; total: number }>();
  const data = res.data?.data;
  // The window shows the row as the sheet has it now, so a day just changed shows its new word.
  const [openId, setOpenId] = useState<string | null>(null);
  const open: TeacherSheetRow | undefined = data?.teachers.find((t) => t.id === openId);

  function change(patch: Record<string, string>) {
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value) out.set(key, value);
          else out.delete(key);
        }
        return out;
      },
      { replace: true }
    );
  }

  const oneDay = !!data && data.days.length === 1;

  return (
    <div className="space-y-5">
      {/* One line: the days, the search, the class; for one day when school runs. It wraps on a narrow screen. */}
      <div role="search" aria-label="Find teachers" className="flex flex-wrap items-center gap-2.5">
        {/* The search first, the days on its right (2026-12-26, the owner). */}
        <div className="min-w-[14rem] flex-1">
          <Input aria-label="Search the teachers" icon={Search} placeholder="Search teacher" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <DateRangeControl range={range} noFuture onChange={(next) => change({ from: next.from, to: next.to })} />
        {/* One day: no "1 working day" and no date on the timing (the date box already says the day; 2026-12-26, the owner). */}
        {data && !oneDay && <WorkingDaysPill days={data.workingDays} />}
        {oneDay && data.days[0].start && data.days[0].end && (
          <p className="rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-semibold text-foreground-muted shadow-card">
            School {clock12(data.days[0].start)} to {clock12(data.days[0].end)}
          </p>
        )}
      </div>

      {/* The class, as cards under the line like the Student page (2026-12-26, the owner): All classes, or a class and its teachers. */}
      {classes.length > 0 && (
        <PickCards
          label="Class"
          value={klass?.id ?? ""}
          onChange={(id) => change({ class: id })}
          cards={[{ value: "", label: "All classes", share: shares.get("") }, ...classes.map((c) => ({ value: c.id, label: c.name, share: shares.get(c.id) }))]}
        />
      )}

      {res.isFetching && !data ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !data ? (
        <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the attendance."}</Card>
      ) : (
        <div aria-busy={res.isFetching || undefined} className={cn("space-y-5 transition-opacity", res.isFetching && "opacity-70")}>
          <section aria-label="About the teachers' attendance" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Teachers" value={data.summary.teachers} icon={UsersRound} tone="primary" />
            <StatTile label="Present" value={data.summary.present} icon={UserRoundCheck} tone="success" />
            <StatTile label="Late" value={data.summary.late} icon={ClockAlert} tone="warning" />
            <StatTile label="Half day" value={data.summary.half_day} icon={Clock4} tone="navy" />
            <StatTile label="Absent" value={markedAbsent(data.summary)} icon={CalendarX2} tone="danger" />
            <StatTile label="Not marked" value={data.summary.not_marked ?? 0} icon={CircleHelp} tone="warning" />
          </section>

          {data.teachers.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              <PrintButtons
                make={() => [peopleSheet({ title: "Attendance of the teachers", person: "Teacher", about: [klass?.name, search && `Search: ${search}`].filter((x): x is string => !!x), rows: data.teachers, days: data.days, from: data.from, to: data.to, asked: range.to })]}
                disabled={res.isFetching}
              />
            </div>
          )}
          {data.teachers.length > 0 ? (
            <PeopleSheetTable rows={data.teachers} days={data.days} from={data.from} to={data.to} person="Teacher" label={oneDay ? "Attendance of the teachers on the day" : "Attendance of the teachers"} onOpen={setOpenId} marking={marking} />
          ) : search ? (
            <Card className="flex flex-col items-center gap-3 px-5 py-10 text-center">
              <p className="text-sm text-foreground-muted">No teacher matches</p>
              <Button variant="outline" size="sm" onClick={() => setText("")}>
                Clear search
              </Button>
            </Card>
          ) : (
            <Card className="px-5 py-10 text-center text-sm text-foreground-muted">{klass ? "No teacher in this class yet" : "No teacher yet"}</Card>
          )}
        </div>
      )}
      {/* Changing a day there is for whoever marks the teachers (attendance.markPeople, 2026-12-26). */}
      {open && <TeacherDaysDialog teacher={open} canChange={can("attendance.markPeople")} onClose={() => setOpenId(null)} />}
    </div>
  );
}
