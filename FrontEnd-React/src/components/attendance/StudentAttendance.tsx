import { type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useGetStudentsAttendanceQuery, useGetStudentsTodayQuery } from "../../redux/api/attendanceApi";
import { attendanceUnits, pickedUnit, studentStartRange } from "../../utils/attendance";
import { useYearView } from "../../hooks/useYearView";
import { useAppSelector } from "../../redux/hooks";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";
import { WorkingDaysPill } from "./WorkingDaysPill";
import { Card } from "../ui/Card";
import { DateRangeControl } from "../ui/DateRangeControl";
import { Skeleton } from "../ui/Skeleton";
import { NotTakenStrip } from "./NotTakenStrip";
import { StudentRangeSheet } from "./StudentRangeSheet";

/** A group of choices that is one at a time, drawn as chips (the classes, the sections). */
function Chips({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  return (
    // On a wide screen (1420px and more) the choices are ONE line (the reference's); a screen too narrow for them scrolls the line, a phone wraps it.
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5 min-[1420px]:-m-1 min-[1420px]:flex-nowrap min-[1420px]:overflow-x-auto min-[1420px]:p-1">
      {options.map((o) => (
        <label key={o.value} className="relative block shrink-0">
          <input type="radio" className="peer sr-only" name={`chips-${label}`} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span
            className={cn(
              "inline-flex h-8 cursor-pointer select-none items-center whitespace-nowrap rounded-lg border px-2 text-[12.5px] font-semibold transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-primary/20",
              value === o.value ? "border-transparent bg-primary-soft text-primary-deep ring-2 ring-inset ring-primary/40" : "border-border bg-surface text-foreground hover:border-primary/50"
            )}
          >
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

/** One line of the Filters card: its name on the left (above on a phone), the choices beside it. */
function FilterRow({ label, tall = false, children }: { label: string; tall?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:gap-2">
      {/* `tall`: the row holds the 40px date box, so the name sits level with its middle. */}
      <span aria-hidden className={cn("shrink-0 text-[13px] font-medium text-foreground sm:w-[4.5rem]", tall ? "sm:pt-2.5" : "sm:pt-1.5")}>
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/**
 * Student attendance for the school (Attendance > Student, 2026-11-06): ONE row of classes (2026-11-17): a class with one section (or none) is
 * "Class 1"; a class with two or more is one chip a section, "Class 5A", "Class 5B". No Section row, no "All sections". The children of what is picked come with their marks for the days asked (this week, Monday to Saturday, to start
 * with since 2026-11-16): a column for each day up to a month (P, A, L; a day nobody took is empty, a holiday is said), then their counts and
 * percentage; a longer range shows the counts only. A week or less is a register: bigger marks and a Remarks column with the reasons.
 * A day's heading opens that day in two sides, Present and Absent. A child's name opens their days with the reason of each absence.
 * What is picked is kept in the address.
 *
 * The school ONLY LOOKS (2026-11-17): nothing here marks; a cell with no mark says "Not taken". The class teacher takes the day on the sheet
 * of their class page (AttendancePanel).
 */
export function StudentAttendance() {
  const [params, setParams] = useSearchParams();
  const structure = useGetStructureQuery();
  const classes = structure.data?.data.classes ?? [];
  const today = todayInIndia();
  const { viewing } = useYearView();
  const start = studentStartRange(today, viewing);

  // The chips: a class with one section (or none) is one, a class with more is one chip a section (Class 5A, Class 5B).
  const units = attendanceUnits(classes);
  const picked = pickedUnit(units, params.get("class"), params.get("section"));
  const range = { from: params.get("from") ?? start.from, to: params.get("to") ?? start.to };

  // The same question as the sheet below (one request: RTK Query shares it), for the working days beside the date box.
  const data = useGetStudentsAttendanceQuery({ classId: picked?.classId ?? "", sectionId: picked?.sectionId ?? "all", ...range }, { skip: !picked }).data?.data;
  // The classes that have not taken today's attendance (a warning above the list; a failed read leaves it out). Not asked while a year
  // that is over is open: today is not in it.
  const looking = useAppSelector((state) => state.yearView.yearId !== null);
  const pending = useGetStudentsTodayQuery(undefined, { skip: looking }).data?.data.pending ?? [];

  function change(patch: Record<string, string>) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === "") next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true }
    );
  }

  if (structure.isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  if (!picked) return <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No class yet</Card>;

  return (
    <div className="space-y-5">
      {pending.length > 0 && <NotTakenStrip pending={pending} onPick={(p) => change({ class: p.classId, section: p.sectionId ?? "", from: today, to: today })} />}
      {/* The class, the section and the days: one card, with the way to take attendance at the end of the last row. */}
      <section aria-label="Filters" className="space-y-3 rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3.5 shadow-card">
        <h2 className="text-[15px] font-bold text-foreground">Filters</h2>
        {/* ONE row of choices: a class with one section is "Class 1"; a class with two or more is "Class 5A", "Class 5B". No Section row. */}
        <FilterRow label="Class">
          <Chips
            label="Class"
            value={picked.key}
            options={units.map((u) => ({ value: u.key, label: u.label }))}
            onChange={(key) => {
              const chosen = units.find((u) => u.key === key);
              if (chosen) change({ class: chosen.classId, section: chosen.sectionId ?? "" });
            }}
          />
        </FilterRow>
        {/* The days: one box with arrows and the window "Select date range" (the whole app's date filter), not two date boxes and a row of buttons. */}
        <FilterRow label="Date Range" tall>
          <div className="flex flex-wrap items-center gap-2.5">
            <DateRangeControl range={range} noFuture onChange={(r) => change({ from: r.from, to: r.to })} />
            {data && <WorkingDaysPill days={data.workingDays} />}
          </div>
        </FilterRow>
      </section>

      <StudentRangeSheet classId={picked.classId} sectionId={picked.sectionId ?? "all"} range={range} />
    </div>
  );
}
