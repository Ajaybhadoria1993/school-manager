import type { AttendanceStatus, ClassItem, DateRange, RegisterDay, StudentRangeDay, StudentRangeRow, TeacherDayStatus, TeacherRecord, TeacherSheetRow } from "../types";
import { sectionedName } from "./academics";
import { addDays, monthBounds, shiftMonth } from "./calendar";

/** The rules of the attendance pages (2026-11-06): the ranges the school picks, the words for a teacher's time, how a day's mark looks. */

export interface RangePreset {
  id: "today" | "week" | "lastWeek" | "month" | "lastMonth" | "quarter";
  label: string;
  from: string;
  to: string;
}

/**
 * The Monday-to-Saturday week a day belongs to (2026-11-16). Sunday is not a school day, so a Sunday belongs to the week that ended the
 * day before; `back` weeks earlier for last week.
 */
function schoolWeek(day: string, back = 0): { from: string; to: string } {
  const weekday = new Date(`${day}T00:00:00.000Z`).getUTCDay(); // 0 is Sunday
  const monday = addDays(day, weekday === 0 ? -6 : 1 - weekday);
  const from = addDays(monday, -7 * back);
  return { from, to: addDays(from, 5) };
}

/**
 * The ranges the school picks in one click. `today` is "2026-11-06". The pages ask for the weeks too (`weeks`), after Today: the students'
 * page opens on This week, the teachers' and the staff page on the month (2026-11-17: they have the week buttons as well).
 */
export function rangePresets(today: string, weeks = false): RangePreset[] {
  const month = today.slice(0, 7);
  return [
    { id: "today", label: "Today", from: today, to: today },
    ...(weeks ? ([{ id: "week", label: "This week", ...schoolWeek(today) }, { id: "lastWeek", label: "Last week", ...schoolWeek(today, 1) }] as RangePreset[]) : []),
    { id: "month", label: "This month", ...monthBounds(month) },
    { id: "lastMonth", label: "Last month", ...monthBounds(shiftMonth(month, -1)) },
    { id: "quarter", label: "Last 3 months", from: monthBounds(shiftMonth(month, -2)).from, to: monthBounds(month).to },
  ];
}

/** The days the Student page opens on: this week, or, while a year that is over is open, that year's last month (see `startRange`). */
export function studentStartRange(today: string, over: { endDate: string } | null): { from: string; to: string } {
  return over ? startRange(today, over) : schoolWeek(today);
}

/**
 * The days an attendance page opens on: this month, or, while a year that is over is open, the last month of that year (this month is
 * after it, so it would show nothing). A year that has not reached its end date yet opens on the month of today.
 */
export function startRange(today: string, over: { endDate: string } | null): { from: string; to: string } {
  if (!over) return monthBounds(today.slice(0, 7));
  return monthBounds((over.endDate < today ? over.endDate : today).slice(0, 7));
}

/**
 * The days the Teacher and Staff pages open on (2026-11-17): today, the one day that answers "who came, and at what time". While a year that
 * is over is open, today is not in it, so they open on that year's last month (see `startRange`).
 */
export function todayStartRange(today: string, over: { endDate: string } | null): { from: string; to: string } {
  return over ? startRange(today, over) : { from: today, to: today };
}

/** One chip of the Class row: a class, or one section of a class that has two or more (the whole class is never one chip). */
export interface AttendanceUnit {
  key: string;
  classId: string;
  /** Null for a class that has no section; the section's id for a class with one or more. */
  sectionId: string | null;
  /** "Class 1", "Class 5A": the section is named only when the class has two or more. */
  label: string;
}

/**
 * The chips of the attendance page, in the school's order: a class with no section or one section is one chip ("Class 1"); a class with
 * two or more is one chip for each section ("Class 5A", "Class 5B"). There is no separate Section row and no "All sections".
 */
export function attendanceUnits(classes: readonly Pick<ClassItem, "id" | "name" | "sections">[]): AttendanceUnit[] {
  return classes.flatMap((c): AttendanceUnit[] => {
    if (c.sections.length === 0) return [{ key: c.id, classId: c.id, sectionId: null, label: c.name }];
    const sections = [...c.sections].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    return sections.map((s) => ({ key: `${c.id}:${s.id}`, classId: c.id, sectionId: s.id, label: sectionedName(c.name, s.name, sections.length) }));
  });
}

/**
 * The chip an address points at: the class and section it names; a class without a section named (an old link) opens its first chip;
 * a class that is not there any more opens the first chip of all.
 */
export function pickedUnit(units: readonly AttendanceUnit[], classId: string | null, sectionId: string | null): AttendanceUnit | undefined {
  return units.find((u) => u.classId === classId && u.sectionId === (sectionId || null)) ?? units.find((u) => u.classId === classId) ?? units[0];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** How many days a range holds, both ends counted (0 when it is the wrong way round). */
export function dayCount(from: string, to: string): number {
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1;
  return Number.isNaN(days) || days < 1 ? 0 : days;
}

/** Up to a month every day has a column of its own; a longer range is shown by its counts (and one child's days in a window). */
export const showsEveryDay = (days: number) => days >= 1 && days <= 31;

/** A week is shown roomy, in the style of a register: a week or less (7 days) has bigger marks and a Remarks column. */
export const isWeekRange = (days: number) => days >= 1 && days <= 7;

/**
 * The columns of a week's register. The server stops at today, so on a Monday it sends Monday only; the register shows the whole week
 * asked for, and the days after the last one sent are columns that have not come yet (`coming`: nothing to mark, nothing to open). A range
 * longer than a week, or a week that is over, is left as the server sent it. Never a column before the range starts.
 */
export function weekColumns(days: StudentRangeDay[], range: DateRange, serverTo: string): RegisterDay[] {
  if (!isWeekRange(dayCount(range.from, range.to))) return days;
  const after = addDays(serverTo, 1);
  const coming: RegisterDay[] = [];
  for (let date = after > range.from ? after : range.from; date <= range.to; date = addDays(date, 1)) {
    coming.push({ date, weekday: new Date(`${date}T00:00:00.000Z`).getUTCDay() || 7, holiday: null, taken: false, coming: true });
  }
  return [...days, ...coming];
}

/** The letter over a day's column: 1 is Monday, 7 is Sunday. */
export const weekdayLetter = (weekday: number): string => "MTWTFSS"[weekday - 1] ?? "";

/**
 * Did the child come? The school wants two answers, not four (2026-11-17): present and late are a child who came (late is still there),
 * absent and leave a child who did not. The percentage of the server counts the same way.
 */
export const cameToSchool = (status: AttendanceStatus): boolean => status === "present" || status === "late" || status === "half_day";

export interface DayMark {
  student: StudentRangeRow;
  status: AttendanceStatus;
  reason: string | null;
}

/**
 * One day of a class in two sides (the click on a day's heading): Present holds the children who were there (late is still there, and
 * says so), Absent the ones who were not (a child on leave is not there either, and says so). Each side keeps the order given (the
 * roll). A child with no mark that day (they had not joined) is on neither.
 */
export function daySplit(students: readonly StudentRangeRow[], date: string): { present: DayMark[]; absent: DayMark[] } {
  const present: DayMark[] = [];
  const absent: DayMark[] = [];
  for (const student of students) {
    const mark = student.records.find((r) => r.date === date);
    if (!mark) continue;
    (cameToSchool(mark.status) ? present : absent).push({ student, status: mark.status, reason: mark.reason });
  }
  return { present, absent };
}

/** "On time", "Late by 12 min", "Late by 1 h 5 min"; nothing when it is not known. */
export function lateText(minutes: number | null): string {
  if (minutes === null) return "";
  if (minutes <= 0) return "On time";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `Late by ${[h > 0 ? `${h} h` : "", m > 0 ? `${m} min` : ""].filter(Boolean).join(" ")}`;
}

export const percentText = (percent: number | null): string => (percent === null ? "–" : `${percent}%`);

/** The least attendance a school expects (75%): below it the percentage is marked. */
export const LOW_ATTENDANCE_PERCENT = 75;
export const isLowPercent = (percent: number | null): boolean => percent !== null && percent < LOW_ATTENDANCE_PERCENT;

export interface Look {
  label: string;
  /** The one character in a day's cell of the grid. */
  letter: string;
  /** The tint of a cell or pill of this status. */
  tone: string;
}

const LOOKS: Record<TeacherDayStatus, Look> = {
  present: { label: "Present", letter: "P", tone: "bg-success-soft text-success" },
  late: { label: "Present · Late", letter: "P·L", tone: "bg-warning-soft text-warning" },
  half_day: { label: "Half day", letter: "H", tone: "bg-half-soft text-half" },
  absent: { label: "Absent", letter: "A", tone: "bg-danger-soft text-danger" },
  leave: { label: "Leave", letter: "Lv", tone: "bg-info-soft text-info" },
  off: { label: "Off", letter: "–", tone: "bg-surface-muted text-foreground-muted" },
  holiday: { label: "Holiday", letter: "Ho", tone: "bg-info-soft text-info" },
  no_login: { label: "No login", letter: "?", tone: "bg-surface-muted text-foreground-muted" },
  pending: { label: "Not yet", letter: "·", tone: "bg-surface-muted text-foreground-muted" },
  upcoming: { label: "Coming", letter: "·", tone: "bg-surface-muted text-foreground-muted" },
  before: { label: "Not counted", letter: "", tone: "bg-surface-muted text-foreground-muted" },
  added_late: { label: "Added after school hours", letter: "", tone: "bg-surface-muted text-foreground-muted" },
};

export const teacherLook = (status: TeacherDayStatus): Look => LOOKS[status];

/** A day nobody marked once school ended (or that has passed): still counted as a day not come, but said as Not marked. */
const NOT_MARKED: Look = { label: "Not marked", letter: "NM", tone: "bg-warning-soft text-warning" };

/**
 * A day of a teacher or staff member as the pages show it (2026-12-28, the owner: "absent jb mano jab kisi n mark ki ho"): Absent only when
 * someone marked it (the school, or the person); an absence the server worked out, with no mark, is Not marked.
 */
export const dayLook = (record: Pick<TeacherRecord, "status" | "source">): Look => (record.status === "absent" && !record.source ? NOT_MARKED : LOOKS[record.status]);

/** The absences someone marked, of a tally or a summary (`not_marked` is the part of `absent` nobody marked). */
export const markedAbsent = (t: { absent: number; not_marked?: number }): number => t.absent - (t.not_marked ?? 0);

/** A day the teacher or staff member has a word for (they marked, or the school did; a leave): counted as taken on the cards. An absence nobody marked is not (2026-12-28). */
const MARKED: readonly TeacherDayStatus[] = ["present", "late", "half_day", "absent", "leave"];
/** A day still without a word (school is on and they have not marked; or they have no login to mark with; or school ended with no mark): not taken. Any other day is not counted. */
const UNMARKED: readonly TeacherDayStatus[] = ["pending", "no_login"];

/**
 * For one day (2026-12-26, the owner: "jitna attendance h utna green rhe baaki red"): how many people have a mark, of how many are expected,
 * for everyone ("") and for each group `groupsOf` gives a person (a teacher's classes, a staff member's department). The cards of Teacher and
 * Staff attendance say Taken, Not taken or "3/6 taken".
 */
export function markShares(rows: readonly TeacherSheetRow[] | undefined, date: string, groupsOf: (row: TeacherSheetRow) => readonly string[]): Map<string, { done: number; total: number }> {
  const out = new Map<string, { done: number; total: number }>();
  const add = (key: string, done: boolean) => {
    const was = out.get(key) ?? { done: 0, total: 0 };
    out.set(key, { done: was.done + (done ? 1 : 0), total: was.total + 1 });
  };
  for (const row of rows ?? []) {
    const record = row.records.find((r) => r.date === date);
    const status = record?.status;
    if (!record || !status || !(MARKED.includes(status) || UNMARKED.includes(status))) continue;
    const done = MARKED.includes(status) && !(status === "absent" && !record.source);
    add("", done);
    for (const key of groupsOf(row)) add(key, done);
  }
  return out;
}
