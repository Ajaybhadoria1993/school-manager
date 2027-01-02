import { useState } from "react";
import { Backpack, CalendarCheck2, CalendarX2, Percent } from "lucide-react";
import { useGetStudentsAttendanceQuery } from "../../redux/api/attendanceApi";
import { getApiError } from "../../utils/apiErrors";
import { cameToSchool, dayCount, isLowPercent, isWeekRange, percentText, showsEveryDay, weekColumns, weekdayLetter } from "../../utils/attendance";
import { shortDay } from "../../utils/calendar";
import { cn } from "../../utils/helpers";
import { STUDENT_PAGE_SIZES } from "../../constants/students";
import { studentRegisterSheet } from "../../utils/sheets/attendance";
import { todayInIndia } from "../../utils/students";
import type { AttendanceStatus, RegisterDay, StudentRangeDay, StudentRangeRow } from "../../types";
import { StatTile } from "../dashboard/school/StatTile";
import { PrintButtons } from "../print/PrintButtons";
import { StudentPager } from "../students/StudentPager";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { DaySplitDialog } from "./DaySplitDialog";
import { StudentDaysDialog } from "./StudentDaysDialog";
import { StudentTags } from "../students/StudentTags";

/**
 * What is said of a mark (the hover and the screen reader: the true word and the reason). What is SHOWN is two things only (2026-11-17):
 * a P for a child who came and an A for one who did not (absent or leave); since 2026-12-18 a late child is P·L and a half day is H.
 * `tone` is the soft mark of a month grid; `strong` the fuller circle of a week's register (the reference's).
 */
const MARK: Record<AttendanceStatus, { letter: string; word: string; tone: string; strong: string }> = {
  present: { letter: "P", word: "Present", tone: "bg-success-soft text-success", strong: "bg-success/20 text-success" },
  absent: { letter: "A", word: "Absent", tone: "bg-danger-soft text-danger", strong: "bg-danger/20 text-danger" },
  late: { letter: "P·L", word: "Late", tone: "bg-warning-soft text-warning", strong: "bg-warning/25 text-warning" },
  half_day: { letter: "H", word: "Half day", tone: "bg-half-soft text-half", strong: "bg-half/20 text-half" },
  leave: { letter: "Lv", word: "Leave", tone: "bg-info-soft text-info", strong: "bg-info/20 text-info" },
};
const WEEKDAY_NAME = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TH = "whitespace-nowrap border-b px-3 py-3 text-left text-[13px] font-semibold text-foreground";
const THC = "whitespace-nowrap border-b px-3 py-3 text-center text-[13px] font-semibold text-foreground";

/**
 * The register of one class (or one section of it) for some days: the four counts, then each child with a column for each day up to a month
 * (P, A, P·L, H; a day nobody took is empty, a holiday is said), then their counts and percentage; a longer range shows the counts only. A week
 * or less is read like a register: bigger marks. A day's heading opens that day in two sides, Present and Absent; a child's name opens their days
 * with the reason of each absence. Used by the Register page and, for more than one day, by Attendance > Student (2026-12-26).
 * `sectionId` "all" is the whole class.
 */
export function StudentRangeSheet({ classId, sectionId, range }: { classId: string; sectionId: string; range: { from: string; to: string } }) {
  const today = todayInIndia();
  const res = useGetStudentsAttendanceQuery({ classId, sectionId, ...range });
  const data = res.data?.data;
  const [open, setOpen] = useState<StudentRangeRow | null>(null);
  // The day whose Present / Absent sides are open.
  const [splitDay, setSplitDay] = useState<StudentRangeDay | null>(null);
  // The register is cut into pages here (the sheet is read once for the whole class, so a page asks the server nothing). Another class or
  // range is another list: it starts on its first page.
  const [paged, setPaged] = useState({ key: "", no: 1 });
  const key = `${classId}|${sectionId}|${range.from}|${range.to}`;
  const pageNo = paged.key === key ? paged.no : 1;
  const setPageNo = (no: number) => setPaged({ key, no });
  const limit = STUDENT_PAGE_SIZES[0];

  const days = data ? dayCount(data.from, data.to) : 0;
  const grid = showsEveryDay(days);
  // A week or less is read like a register: bigger marks, and the reasons beside each child.
  const register = grid && isWeekRange(days);
  // The columns: the days the server sent, and for a week the days after today up to Saturday, as days that have not come.
  const columns: RegisterDay[] = data ? (register ? weekColumns(data.days, range, data.to) : data.days) : [];
  const students = data?.students ?? [];
  const totalPages = Math.max(1, Math.ceil(students.length / limit));
  const current = Math.min(pageNo, totalPages);
  const shown = students.slice((current - 1) * limit, current * limit);
  // Counts only mean something once attendance was taken on at least one of the days; before that every number would be a 0 that says nothing.
  const taken = data ? data.days.some((d) => d.taken) : false;
  const sum = data?.summary;
  const thereDays = sum ? sum.present + sum.late + sum.half_day : 0;
  const notThereDays = sum ? sum.absent + sum.leave : 0;

  return (
    <>
      {res.isFetching && !data ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !data ? (
        <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the attendance."}</Card>
      ) : (
        <>
          <section aria-label="About the attendance" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile label="Total Students" value={data.summary.students} icon={Backpack} tone="primary" />
            <StatTile label="Present" value={taken ? thereDays : null} icon={CalendarCheck2} tone="success" />
            <StatTile label="Absent" value={taken ? notThereDays : null} icon={CalendarX2} tone="danger" />
            <StatTile label="Attendance Rate" value={taken ? percentText(data.summary.percent) : null} icon={Percent} tone="info" />
          </section>

          {taken && data.students.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              <PrintButtons make={() => [studentRegisterSheet(data, range.to)]} disabled={res.isFetching} />
            </div>
          )}

          {data.students.length === 0 ? (
            <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No student in this class yet</Card>
          ) : (
            // One card: the register, and its pages at the foot of it (the reference's).
            <section aria-label="Attendance register" className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
              <div className="relative overflow-x-auto">
                <table aria-label={`Attendance of ${data.label}`} className="w-full border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className={TH}>
                        Roll
                      </th>
                      <th scope="col" className={TH}>
                        Student Name
                      </th>
                      <th scope="col" className={TH}>
                        Admission No.
                      </th>
                      {grid &&
                        columns.map((d, at) => {
                          const heading = (
                            <>
                              <span className="block">{register ? WEEKDAY_NAME[d.weekday] : weekdayLetter(d.weekday)}</span>
                              <span className="block">{d.date.slice(8)}</span>
                            </>
                          );
                          return (
                            <th
                              key={d.date}
                              scope="col"
                              aria-label={`${WEEKDAY_NAME[d.weekday]} ${shortDay(d.date)}${d.coming ? ", coming" : d.holiday ? `, Holiday: ${d.holiday}` : !d.taken ? ", attendance not taken" : ""}`}
                              aria-current={d.date === today ? "date" : undefined}
                              title={d.coming ? undefined : d.holiday ? `Holiday: ${d.holiday}` : d.taken ? undefined : "Attendance not taken"}
                              className={cn(
                                "border-b text-center font-semibold leading-tight text-foreground-muted",
                                register ? "min-w-20 px-2 py-2 text-xs" : "px-1 py-2 text-[11px]",
                                // A faint line between the days.
                                at > 0 && "border-l border-l-surface-muted!",
                                // Today's column is outlined, with round corners, from its heading to its last mark: the eye finds the day.
                                d.date === today && "rounded-t-xl border-x-2 border-t-2 border-x-primary/60! border-t-primary/60! bg-primary-soft text-primary-deep",
                                d.holiday && "bg-info-soft text-info",
                                !d.taken && !d.holiday && !d.coming && "opacity-50"
                              )}
                            >
                              {d.taken ? (
                                // A day attendance was taken opens in two sides, Present and Absent.
                                <button
                                  type="button"
                                  aria-label={`Present and absent on ${WEEKDAY_NAME[d.weekday]} ${shortDay(d.date)}`}
                                  onClick={() => setSplitDay(d)}
                                  className="w-full rounded-lg px-1 py-0.5 font-semibold leading-tight transition-colors hover:bg-primary-soft hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
                                >
                                  {heading}
                                </button>
                              ) : (
                                heading
                              )}
                            </th>
                          );
                        })}
                      {taken && (
                        <>
                          <th scope="col" className={THC}>
                            Present
                          </th>
                          <th scope="col" className={THC}>
                            Absent
                          </th>
                          <th scope="col" className={THC}>
                            %
                          </th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((s, i) => {
                      const byDay = new Map(s.records.map((r) => [r.date, r]));
                      const last = i === shown.length - 1;
                      // A line under every row but the last (the pages have their own line).
                      const rule = last ? "" : "border-b";
                      // Days there (late is there) and days not there (leave is not); nothing marked for the child is a dash, not a 0.
                      const marked = s.tally.days > 0;
                      const there = s.tally.present + s.tally.late + s.tally.half_day;
                      const away = s.tally.absent + s.tally.leave;
                      return (
                        <tr key={s.id} className="hover:bg-background">
                          {/* A child the school has given no roll number is numbered by the place in the list. */}
                          <td className={cn("px-3 py-1.5 text-foreground", rule)}>{s.rollNumber ?? (current - 1) * limit + i + 1}</td>
                          <td className={cn("whitespace-nowrap px-3 py-1.5", rule)}>
                            <button type="button" onClick={() => setOpen(s)} className="max-w-[14rem] truncate text-left font-semibold text-foreground hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                              {s.name}
                            </button><StudentTags id={s.id} />
                          </td>
                          <td className={cn("whitespace-nowrap px-3 py-1.5 text-foreground", rule)}>{s.admissionNumber}</td>
                          {grid &&
                            columns.map((d, at) => {
                              const r = byDay.get(d.date);
                              const line = cn(rule, at > 0 && "border-l border-l-surface-muted!");
                              const todayTint = d.date === today && cn("border-x-2 border-x-primary/60! bg-primary-soft/40", last && "rounded-b-xl border-b-2 border-b-primary/60!");
                              // A school day that has come, in a week's register (not a holiday, not a Sunday): one with no mark says so.
                              const schoolDay = register && !d.coming && d.date <= today && !d.holiday && d.weekday !== 7;
                              if (!r) {
                                if (!schoolDay) return <td key={d.date} className={cn("px-1 py-1.5 text-center text-foreground-muted/40", line, todayTint, d.holiday && "bg-info-soft/40")} />;
                                return (
                                  <td key={d.date} className={cn("px-1 py-1.5 text-center", line, todayTint)}>
                                    <span className="whitespace-nowrap text-[11px] font-medium text-foreground-muted">Not taken</span>
                                  </td>
                                );
                              }
                              const m = MARK[r.status];
                              // The true word and the reason are in the hover; what is drawn is P (came), P·L (came late), H (half day) or A (did not).
                              const said = `${s.name}, ${shortDay(d.date)}: ${m.word}${r.reason ? `, ${r.reason}` : ""}`;
                              const shownMark = r.status === "late" || r.status === "half_day" ? m : cameToSchool(r.status) ? MARK.present : MARK.absent;
                              return (
                                <td key={d.date} className={cn("px-1 py-1.5 text-center", line, todayTint)}>
                                  <span
                                    aria-label={said}
                                    title={said}
                                    className={cn("inline-flex items-center justify-center font-semibold", register ? "size-7 rounded-full text-xs" : "h-6 min-w-6 rounded-md px-0.5 text-[11px]", register ? shownMark.strong : shownMark.tone)}
                                  >
                                    {shownMark.letter}
                                  </span>
                                </td>
                              );
                            })}
                          {taken && (
                            <>
                              <td aria-label={marked ? `Present: ${there}` : "Present: none marked"} className={cn("px-3 py-1.5 text-center font-semibold", marked ? "text-success" : "text-foreground-muted", rule)}>
                                {marked ? there : "–"}
                              </td>
                              <td aria-label={marked ? `Absent: ${away}` : "Absent: none marked"} className={cn("px-3 py-1.5 text-center font-semibold", marked ? "text-danger" : "text-foreground-muted", rule)}>
                                {marked ? away : "–"}
                              </td>
                              <td
                                aria-label="Percentage"
                                title={isLowPercent(s.tally.percent) ? "Below 75%" : undefined}
                                className={cn("px-3 py-1.5 text-center font-semibold", isLowPercent(s.tally.percent) ? "text-danger" : marked ? "text-foreground" : "text-foreground-muted", rule)}
                              >
                                {percentText(s.tally.percent)}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {!taken && <p className="border-t px-4 py-3 text-center text-sm text-foreground-muted">Attendance has not been taken for these days yet</p>}
              <div className="border-t px-4 py-3">
                <StudentPager page={{ page: current, limit, total: students.length, totalPages, items: shown }} limit={limit} onPage={setPageNo} compact />
              </div>
            </section>
          )}
        </>
      )}
      {open && data && <StudentDaysDialog student={open} range={{ from: data.from, to: data.to }} onClose={() => setOpen(null)} />}
      {splitDay && data && <DaySplitDialog date={splitDay.date} weekday={splitDay.weekday} label={data.label} students={data.students} onClose={() => setSplitDay(null)} />}
    </>
  );
}
