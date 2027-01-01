import { clock12 } from "./clock";
import type { Chip } from "../components/ui/ChipPicker";
import type { ChildPaper, Exam, ExamClassRef, ExamDetail, ExamPaper, ExamTimes, ExamType, PaperPart } from "../types";
import { addDays, shortDay } from "./calendar";

/** The kinds of exam and test the school can schedule. `full` ones take over the school day (they can have school hours). */
export const EXAM_TYPE_OPTIONS: { value: ExamType; label: string; full: boolean }[] = [
  { value: "half_yearly", label: "Half-yearly exam", full: true },
  { value: "annual", label: "Annual exam", full: true },
  { value: "quarterly", label: "Quarterly exam", full: true },
  { value: "pre_board", label: "Pre-board exam", full: true },
  { value: "unit_test", label: "Unit test", full: false },
  { value: "monthly_test", label: "Monthly test", full: false },
  { value: "class_test", label: "Class test", full: false },
  { value: "other", label: "Other test", full: false },
];

export const EXAM_TYPE_CHIPS: Chip[] = EXAM_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }));
export const isFullExam = (type: ExamType) => EXAM_TYPE_OPTIONS.find((o) => o.value === type)?.full ?? false;

const NAMES: Record<ExamType, string> = {
  half_yearly: "Half-Yearly Exam",
  annual: "Annual Exam",
  quarterly: "Quarterly Exam",
  pre_board: "Pre-Board Exam",
  unit_test: "Unit Test",
  monthly_test: "Monthly Test",
  class_test: "Class Test",
  other: "",
};
/** The name offered for a kind ("Half-Yearly Exam"); the school may change it. */
export const defaultExamName = (type: ExamType) => NAMES[type];
/** True while the name is still one of the offered ones (or empty), so choosing another kind may replace it. */
export const isOfferedName = (name: string) => name.trim() === "" || Object.values(NAMES).includes(name.trim());

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const asDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

/** "09:00" -> 540 (minutes after midnight); NaN for anything else. */
export function minutesOf(clock: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock);
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

const clockOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export { clock12 };

/** When a paper that starts at `start` and lasts `minutes` ends, "12:00" ("" while the start or the time is not a number). */
export function endClock(start: string, minutes: number): string {
  const from = minutesOf(start);
  return Number.isNaN(from) || !Number.isFinite(minutes) ? "" : clockOf(from + minutes);
}

/** 40 -> "40 min", 180 -> "3 h", 90 -> "1 h 30 min". */
export function durationText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 ? `${h} h` : "", m > 0 ? `${m} min` : ""].filter(Boolean).join(" ");
}

/** "Tue, 15 Sep", or with the year: "Tue, 15 Sep 2026". */
export function weekdayDay(day: string, withYear = false): string {
  return `${WEEKDAYS[asDate(day).getUTCDay()]}, ${shortDay(day)}${withYear ? ` ${day.slice(0, 4)}` : ""}`;
}

/** The days an exam runs: "15 Sep to 26 Sep 2026", "30 Oct 2026" for one day, "28 Dec 2026 to 5 Jan 2027" across a year. */
export function examDays(start: string, end: string): string {
  if (start === end) return `${shortDay(start)} ${start.slice(0, 4)}`;
  return start.slice(0, 4) === end.slice(0, 4) ? `${shortDay(start)} to ${shortDay(end)} ${end.slice(0, 4)}` : `${shortDay(start)} ${start.slice(0, 4)} to ${shortDay(end)} ${end.slice(0, 4)}`;
}

const byTime = (a: ExamPaper, b: ExamPaper) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.subject.name.localeCompare(b.subject.name);

/** What a class does and when, leaving out the topic and marks: two classes with the same slots have "the same dates and times". */
const slotOf = (p: ExamPaper) => `${p.subject.id}|${p.date}|${p.startTime}|${p.durationMinutes}`;

export interface ClassGroup {
  classes: ExamClassRef[];
  papers: ExamPaper[];
}

/**
 * The classes that write the same papers on the same days at the same times, together (so "Class 1, 2 and 3 have one timetable" is one
 * card), in the school's class order. A group lists every paper of its classes: one that only some of them write is in each group it
 * belongs to, and two papers of one slot with different topics are both kept.
 */
export function groupByTimetable(papers: ExamPaper[]): ClassGroup[] {
  const classes = new Map<string, ExamClassRef>();
  const slots = new Map<string, Set<string>>();
  const ofClass = new Map<string, ExamPaper[]>();
  for (const p of papers) {
    for (const c of p.classes) {
      classes.set(c.id, c);
      slots.set(c.id, (slots.get(c.id) ?? new Set()).add(slotOf(p)));
      ofClass.set(c.id, [...(ofClass.get(c.id) ?? []), p]);
    }
  }
  const groups = new Map<string, ClassGroup>();
  for (const c of [...classes.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))) {
    const signature = [...(slots.get(c.id) ?? [])].sort().join(";");
    const group = groups.get(signature) ?? { classes: [], papers: [] };
    group.classes.push(c);
    for (const p of ofClass.get(c.id) ?? []) if (!group.papers.some((q) => q.id === p.id)) group.papers.push(p);
    groups.set(signature, group);
  }
  return [...groups.values()].map((g) => ({ ...g, papers: [...g.papers].sort(byTime) }));
}

/** The days that have papers, in date order, each with its papers in time order. */
export function groupByDate(papers: ExamPaper[]): { date: string; papers: ExamPaper[] }[] {
  const days = new Map<string, ExamPaper[]>();
  for (const p of [...papers].sort(byTime)) days.set(p.date, [...(days.get(p.date) ?? []), p]);
  return [...days.entries()].map(([date, list]) => ({ date, papers: list }));
}

/** The day after, leaving Sunday out. */
const nextSchoolDay = (day: string) => {
  const next = addDays(day, 1);
  return asDate(next).getUTCDay() === 0 ? addDays(next, 1) : next;
};

/**
 * What a new row of a timetable starts with, so a whole timetable is filled quickly: the first one on the exam's first day at the
 * hour the school starts (3 hours for an exam, 40 minutes for a test); each next one the next day at the same time and length, not on a
 * Sunday, and never after the exam's last day.
 */
export function nextRowDefaults(
  previous: { date: string; startTime: string; durationMinutes: number } | null,
  exam: Pick<Exam, "startDate" | "endDate" | "full" | "schoolHours">
): { date: string; startTime: string; durationMinutes: number } {
  if (!previous) return { date: exam.startDate, startTime: exam.schoolHours?.start ?? "09:00", durationMinutes: exam.full ? 180 : 40 };
  const next = nextSchoolDay(previous.date);
  return { date: next > exam.endDate ? exam.endDate : next, startTime: previous.startTime, durationMinutes: previous.durationMinutes };
}

/** The times to come before a paper the school picks from (an exam that has another one keeps it as a choice). */
const REPORT_MINUTES = [15, 30, 45, 60, 90];
export const reportChoices = (kept?: number | null) =>
  [...new Set([...REPORT_MINUTES, ...(kept ? [kept] : [])])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: `${durationText(n)} before` }));

/** "Oral absent": the lines of a split paper a child was away for, the others being given. */
export const absentInText = (names: readonly string[] | undefined): string | null => (names && names.length > 0 ? `${names.join(", ")} absent` : null);
/** "Come by 8:30 AM", or nothing when the exam does not say how long before to come. */
export const comeBy = (reportTime: string | null | undefined) => (reportTime ? `Come by ${clock12(reportTime)}` : null);

/** The Exam Time Table tab of an exam on the Exam page, opened on a class (2026-11-27: Add timetable and Edit timetable go there). */
export const timetableTabOf = (examId: string, classId?: string) => `/school/exam-timetable?exam=${examId}${classId ? `&class=${classId}` : ""}`;

/** The classes an exam is for, in the school's order (an exam from an older server, which does not say them: the classes of its papers). */
export function classesOfExam(exam: Pick<ExamDetail, "audience" | "papers">): ExamClassRef[] {
  if (exam.audience) return exam.audience.classes;
  const found = new Map(exam.papers.flatMap((p) => p.classes).map((c) => [c.id, c]));
  return [...found.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

/** Every day of an exam, its first to its last (one class's timetable has a row for each, 2026-11-27). */
export function examDates(start: string, end: string): string[] {
  const days: string[] = [];
  for (let day = start; day <= end && days.length < 400; day = addDays(day, 1)) days.push(day);
  return days;
}

/**
 * The time a new paper of one class starts with on `date` (2026-11-27, a click on a day of the class's timetable): the time of the class's paper
 * before that day (else of its first one), so a class's papers keep one time; with none, the school's hours of an older exam or 9:00, for 3 hours
 * (an exam) or 40 minutes (a test).
 */
export function classDayDefaults(exam: Pick<Exam, "full" | "schoolHours">, papers: ExamPaper[], date: string): { startTime: string; endTime: string } {
  const sorted = [...papers].sort(byTime);
  const like = [...sorted].reverse().find((p) => p.date < date) ?? sorted[0];
  if (like) return { startTime: like.startTime, endTime: like.endTime };
  const startTime = exam.schoolHours?.start ?? "09:00";
  return { startTime, endTime: endClock(startTime, exam.full ? 180 : 40) };
}

/** The time a class has of its own in the exam, or null when it follows the common one. */
export const ownTiming = (exam: Pick<ExamDetail, "classTimings">, classId: string): ExamTimes | null => {
  const own = exam.classTimings?.find((t) => t.classId === classId);
  return own ? { startTime: own.startTime, endTime: own.endTime } : null;
};

/**
 * When a class writes (2027-01-01, the owner: one time for all, another for a class that needs it): its own time, else the exam's. While the school has set none: the time its
 * papers have, else the papers of the other classes that follow the common time, else 9:00 for 3 hours (an exam) or 40 minutes (a test). `null` is no class: the common time.
 */
export function classTiming(exam: Pick<ExamDetail, "full" | "schoolHours" | "papers" | "timing" | "classTimings">, classId: string | null): ExamTimes {
  const set = (classId ? ownTiming(exam, classId) : null) ?? exam.timing;
  if (set) return { startTime: set.startTime, endTime: set.endTime };
  const mine = classId ? exam.papers.filter((p) => p.classIds.includes(classId)) : [];
  const like = mine.length > 0 ? mine : exam.papers.filter((p) => p.classIds.some((c) => !ownTiming(exam, c)));
  return classDayDefaults(exam, like, "9999-12-31");
}

/** "Time: 9:00 AM to 12:00 PM · Come by 8:30 AM". */
export const timeWords = (times: ExamTimes, reportBefore?: number | null): string =>
  commonTime([{ ...times, reportTime: reportBefore ? clockOf(Math.max(0, minutesOf(times.startTime) - reportBefore)) : null }]) ?? "";

/** Marks go in whole or half marks ("42", "42.5"; not "33.3"): the server keeps the same rule. */
export const isHalfMark = (marks: number) => Number.isFinite(marks) && Number.isInteger(marks * 2);

/** A student's name or admission number holds what is typed in a search box (nothing typed: everyone). */
export const matchesStudent = (student: { name: string; admissionNumber: string }, typed: string) => {
  const wanted = typed.trim().toLowerCase();
  return !wanted || student.name.toLowerCase().includes(wanted) || student.admissionNumber.toLowerCase().includes(wanted);
};

/** The Result tables: every column and row ruled, like the exam time table, inside their card's own border. */
export const RESULT_TABLE =
  "w-full border-collapse text-left text-sm [&_td]:border [&_th]:border [&_tr>*:first-child]:border-l-0 [&_tr>*:last-child]:border-r-0 [&_thead_th]:border-t-0 [&_tbody_tr:last-child>*]:border-b-0";

/**
 * What a child scored in one paper, in words: "45 / 50 · 90%", "Absent", or, for a paper that was held (its day has come) with no marks
 * yet, "Marks not in yet". A paper still to come says nothing (null).
 */
export function resultText(paper: Pick<ChildPaper, "date" | "maxMarks" | "result">, today: string): string | null {
  const { result } = paper;
  if (result) {
    if (result.absent) return "Absent";
    const of = paper.maxMarks === null ? "" : ` / ${paper.maxMarks}`;
    return `${result.marks}${of}${result.percent === null ? "" : ` · ${result.percent}%`}`;
  }
  return paper.date <= today ? "Marks not in yet" : null;
}

// ---- The date sheet (2026-12-04) ----------------------------------------------------------------------------------------------------------

const LONG_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** A day as a date sheet writes it: "Friday" and "04.12.2026". */
export const sheetDay = (day: string) => LONG_WEEKDAYS[asDate(day).getUTCDay()];
export const sheetDate = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;

/** "Time: 9:00 AM to 12:00 PM · Come by 8:30 AM" when all these papers have one time; null when they differ, or there are none. */
export function commonTime(papers: readonly { startTime: string; endTime: string; reportTime?: string | null }[]): string | null {
  const [first, ...rest] = papers;
  if (!first || rest.some((p) => p.startTime !== first.startTime || p.endTime !== first.endTime)) return null;
  return [`Time: ${clock12(first.startTime)} to ${clock12(first.endTime)}`, comeBy(first.reportTime)].filter(Boolean).join(" · ");
}

/** The instructions under a date sheet: how long before to come, and the exam's note. */
export const sheetNotes = (exam: { reportBefore?: number | null; note: string | null }) =>
  [exam.reportBefore ? `Come ${exam.reportBefore} minutes before the exam` : null, exam.note].filter((n): n is string => !!n);

/** The rows of a teacher's date sheet, earliest first: the same paper set class by class (day, time, subject, topic and marks alike) is one row. */
export function sheetRows<P extends { date: string; startTime: string; endTime: string; subject: { id: string; name: string }; topic: string | null; maxMarks: number | null; gradeOnly?: boolean; parts?: PaperPart[]; classes: { order: number }[]; myClassIds: string[] }>(papers: readonly P[]): P[] {
  const rows = new Map<string, P>();
  for (const p of papers) {
    const key = [p.date, p.startTime, p.endTime, p.subject.id, p.topic ?? "", p.gradeOnly ? "grade" : (p.maxMarks ?? ""), JSON.stringify((p.parts ?? []).filter((x) => x.date || x.startTime))].join("|");
    const row = rows.get(key);
    rows.set(key, row ? { ...row, classes: [...row.classes, ...p.classes].sort((a, b) => a.order - b.order), myClassIds: [...row.myClassIds, ...p.myClassIds] } : p);
  }
  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.subject.name.localeCompare(b.subject.name));
}
