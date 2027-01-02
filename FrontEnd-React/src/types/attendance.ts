import type { AttendanceStatus, AttendanceTally, LeaveList } from "./classroom";

/** Attendance for the people who run the school (2026-11-06): the students of any class and the teachers, for any days; a teacher's own mark. */

/** A range of days, "2026-11-01" to "2026-11-30". */
export interface DateRange {
  from: string;
  to: string;
}

// ---- Students ----------------------------------------------------------------------------------------------------------------------------
export interface StudentRangeDay {
  date: string;
  /** Monday is 1, Sunday is 7. */
  weekday: number;
  holiday: string | null;
  /** Attendance was taken for the class (a section of it) on this day. */
  taken: boolean;
}

/** A column of the register: a day the server sent, or (`coming`) a day of the week asked for that has not come yet. */
export interface RegisterDay extends StudentRangeDay {
  coming?: boolean;
}

export interface StudentRangeRecord {
  date: string;
  status: AttendanceStatus;
  reason: string | null;
}

export interface StudentRangeRow {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  /** The section the child is in ("A"); null for a class that is not split. */
  section: string | null;
  /** Only the days attendance was taken. */
  records: StudentRangeRecord[];
  tally: AttendanceTally;
}

export interface StudentRange {
  label: string;
  from: string;
  /** Today at most: nothing after today is asked for. */
  to: string;
  /** How many days of the range asked the school runs (the days still to come too). */
  workingDays: number;
  days: StudentRangeDay[];
  students: StudentRangeRow[];
  summary: { students: number; present: number; absent: number; late: number; half_day: number; leave: number; percent: number | null };
}

// ---- Teachers ----------------------------------------------------------------------------------------------------------------------------
/**
 * What a teacher's day is: `present` / `late` (they marked themselves, `late` after school started), `absent` (not marked by the time
 * school ended), `leave` (the school put the day on leave: not counted against them), `off` (a day the school does not run, or their own off day), `holiday`, `no_login` (a working day of a teacher the school
 * has given no login: they cannot mark, so it is not counted), `pending` (today, school still on, not marked),
 * `upcoming`, `before` (they had not joined or were not in the app yet), `added_late` (added to the app that day after school had ended).
 */
export type TeacherDayStatus = "present" | "late" | "half_day" | "absent" | "leave" | "off" | "holiday" | "no_login" | "pending" | "upcoming" | "before" | "added_late";

export interface LogLine {
  /** "08:42", Indian time. */
  time: string;
  at: string;
  /** The teacher marked themselves, or the school marked or corrected the day. */
  action: "checked_in" | "checked_out" | "marked_by_school";
  /** What the line set the day to. */
  status?: "present" | "absent" | "leave" | "half_day";
  by: { name: string; role: string };
  note: string | null;
}

export interface TeacherRecord {
  /** When they left (a second scan of the school's QR); null or missing when they did not say. */
  checkedOutTime?: string | null;
  date: string;
  status: TeacherDayStatus;
  /** "08:42", Indian time; null when they did not mark. */
  checkedInTime: string | null;
  /** Minutes after school started (0: in time); null when they did not mark, or the school's start is not known. */
  lateByMinutes: number | null;
  /** Why they left before school ended, when they said. */
  leftReason?: string | null;
  /** The school's latest note on the day, and who made the mark (the teacher, or the school). */
  note?: string | null;
  source?: "self" | "school" | null;
  log: LogLine[];
  /** The school marked the day and can take that mark back (Undo, 2026-12-26). */
  canUndo?: boolean;
}

export interface TeacherTally {
  present: number;
  late: number;
  /** Came, and was there for half the day. */
  half_day: number;
  absent: number;
  /** The part of `absent` nobody marked (school ended, or the day passed): shown as Not marked. */
  not_marked?: number;
  /** Days on leave: not counted. */
  leave: number;
  days: number;
  percent: number | null;
}

export interface TeacherSheetRow {
  id: string;
  name: string;
  employeeCode: string | null;
  designation: string | null;
  records: TeacherRecord[];
  tally: TeacherTally;
  /** A staff member's department (their role: "Receptionist", "Peon / attendant"); a teacher's row has none. */
  department?: { key: string; label: string };
  /** A teacher's classes this year (class teacher of, or a subject in), for the counts on the class cards (2026-12-26). */
  classIds?: string[];
  /** For the face beside the name (2026-12-27): their photo as a `data:` address, else a drawing of their gender. */
  gender?: "Male" | "Female" | "Other" | null;
  photo?: string | null;
}

/** What the teachers' sheet is asked (2026-11-22): the days; a class (its teachers only); the words of the search. */
export interface TeacherSheetQuery extends DateRange {
  classId?: string;
  search?: string;
}

export interface SheetDay {
  date: string;
  weekday: number;
  /** The school runs this weekday. */
  working: boolean;
  holiday: string | null;
  /** "08:30" / "14:20": the school's hours that day; null when no timing is set. */
  start: string | null;
  end: string | null;
}

export interface TeacherSheet {
  from: string;
  to: string;
  /** How many days of the range asked the school runs (the days still to come too). */
  workingDays: number;
  days: SheetDay[];
  teachers: TeacherSheetRow[];
  summary: { teachers: number; present: number; late: number; half_day: number; absent: number; not_marked?: number };
}

/** A teacher's own day: what it is, and whether they can mark themselves present now (and why not, when they cannot). */
export interface MyDay extends TeacherRecord {
  school: { start: string | null; end: string | null };
  canCheckIn: boolean;
  why: string | null;
  /** On the answer to a mark: the day had already been marked. */
  alreadyMarked?: boolean;
  /** Today is inside an approved leave: marking asks for a second tick (2026-12-08). */
  onLeave: boolean;
  /** How the school marks: the button, or its QR in the app (then there is no button). */
  method: AttendanceMethod;
  scanOut: boolean;
  /** Until when their own present mark can be taken back (ISO), or null. */
  undoUntil: string | null;
}

export type AttendanceMethod = "button" | "qr";

/** A teacher's own month: every day up to today and the counts, in the shape of one row of the school's sheet. */
export interface TeacherMonth {
  month: string;
  from: string;
  to: string;
  row: TeacherSheetRow;
}

// ---- Staff (2026-11-22): kept like the teachers' ------------------------------------------------------------------------------------------

/** What the staff's sheet is asked: the days; a department (a role key, "receptionist"); the words of the search. */
export interface StaffSheetQuery extends DateRange {
  role?: string;
  search?: string;
}

/** Every staff member, those who also teach too (or one department's), each day of the range; `departments` is the filter's list, the counts are of the department asked for. */
export interface StaffSheet {
  from: string;
  to: string;
  /** How many days of the range asked the school runs (the days still to come too). */
  workingDays: number;
  days: SheetDay[];
  departments: { key: string; label: string; count: number }[];
  staff: TeacherSheetRow[];
  summary: { staff: number; present: number; late: number; half_day: number; absent: number; not_marked?: number; leave: number };
}

/** What the school sets for a teacher's day. */
export interface TeacherDayInput {
  teacherId: string;
  date: string;
  status: "present" | "absent" | "leave" | "half_day";
  /** "08:20": the time they came (Present only; left out = now, or the start of school for a day gone by). */
  time?: string;
  note?: string;
  /** Present or half day with no time: on time, no "came at" (the quick marks of the sheet, 2026-12-26). */
  noTime?: boolean;
  /** A leave of many days: its last day (the working days between are Leave). */
  toDate?: string;
}

/** The school marks a staff member's day (2026-12-26), like a teacher's. */
export type StaffDayInput = Omit<TeacherDayInput, "teacherId"> & { staffId: string };

/** The classes (or sections) that have not taken today's attendance. */
export interface StudentsToday {
  date: string;
  working: boolean;
  holiday: string | null;
  pending: { classId: string; sectionId: string | null; label: string }[];
}

// ---- The day of every class (2026-11-22, Attendance > Student) --------------------------------------------------------------------------

/** What `GET /attendance/students/day` is asked: the day; a class (and a section of it, or "none") to see only it; the words of the search. */
export interface StudentsDayQuery {
  date: string;
  classId?: string;
  sectionId?: string;
  search?: string;
}

export interface StudentsDayLine {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  /** The child's place in the whole class (1 is the first): the number shown for a child with no roll number. */
  position: number;
  status: AttendanceStatus;
  /** The day was saved with no mark for this child (they joined after it). */
  unmarked?: true;
  reason: string | null;
  /** A half day: for how many periods the child was there. */
  periods?: number;
}

/** One class (or section) of the day: its children (only the ones a search found), and its own numbers (always the whole class). */
export interface StudentsDayGroup {
  classId: string;
  sectionId: string | null;
  /** "Class 5", "Class 5A" (two or more sections). */
  label: string;
  classTeacher: { id: string; name: string } | null;
  /** Left out unless the week is kept the Mother teacher way: `classTeacher` is then the class's Mother teacher. */
  motherWay?: true;
  /** The teacher the day's attendance is handed to, when it is. */
  given?: { id: string; name: string; until: string | null };
  /** The class teacher saved the day: otherwise nothing is a mark yet (the page says Not taken). */
  saved: boolean;
  total: number;
  counts: Record<AttendanceStatus, number>;
  students: StudentsDayLine[];
}

export interface StudentsDay {
  date: string;
  holiday: { title: string } | null;
  /** This reader may hand a class's attendance of this day to a teacher. */
  canGive?: true;
  /** In teaching order; a class with nobody a search found is left out. */
  groups: StudentsDayGroup[];
  /** Of every class asked for (a search never narrows it); the counts are of the classes that were taken. */
  summary: { students: number; classes: number; taken: number; counts: Record<AttendanceStatus, number> };
}

// ---- The leave of the teachers and the staff (2026-11-24) ---------------------------------------------------------------------------------
// A person applies from their own login for today or days to come; the school answers on the Leave page. Approved days are "Leave" in the
// attendance, and a teacher's lessons on them can be arranged ahead (Arrangements).

export type StaffLeaveKind = "teacher" | "staff";

/** Another teacher (or staff member) on leave, or asking for it, on the days of one that waits. */
export interface OtherLeave {
  id: string;
  name: string;
  fromDate: string;
  toDate: string;
  status: "approved" | "pending";
}

/** One application: who, their role ("Teacher", "Receptionist"), the days, the reason and where it stands. */
export interface StaffLeave {
  id: string;
  kind: StaffLeaveKind;
  personId: string;
  name: string;
  roleLabel: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  status: "pending" | "approved" | "declined" | "cancelled";
  /** The school's note with the answer. */
  note: string | null;
  decidedBy: { name: string; role: string } | null;
  decidedAt: string | null;
  /** Who took it back ("Meena Singh") and when; null while it stands. */
  cancelledBy?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  /** The person can take it back (their own list): waiting, or approved and not begun. */
  canCancel: boolean;
  /** On the school's list, of one not answered yet. */
  others?: OtherLeave[];
}

/** A day of a teacher's leave with the periods they have on it; `side`: the medium a period is on, for a teacher of more than one. */
export interface LeavePeriodDay {
  date: string;
  holiday: string | null;
  periods: { period: number; start: string; end: string; label: string; subjectName: string; side: string | null }[];
}
export interface LeavePeriodList {
  days: LeavePeriodDay[];
  /** Days of a long leave after the ones listed. */
  moreDays: number;
}

/** The school's list: the applications and how many of the teachers and the staff are waiting in all. */
export interface StaffLeaveList {
  items: StaffLeave[];
  waiting: number;
}

export interface StaffLeaveQuery {
  status: LeaveList;
  who: StaffLeaveKind;
}

export interface StaffLeaveInput {
  fromDate: string;
  toDate?: string | null;
  reason: string;
}

export interface StaffLeaveDecision {
  id: string;
  status: "approved" | "declined";
  note?: string | null;
}

// ---- QR attendance (2026-12-05) ----------------------------------------------------------------------------------------------------------
/** The school's (or the open branch's) attendance QR: what it says, and null until the school makes it. */
export interface AttendanceQr {
  schoolName: string;
  branchName: string | null;
  code: string | null;
  createdAt: string | null;
  /** When a new QR was asked for and still waits for the super admin; null when none does. */
  newCodeAskedAt: string | null;
  /** How the teachers and staff mark (2026-12-08), and whether a later scan of the day is leaving. */
  method: AttendanceMethod;
  scanOut: boolean;
  /** Whether marking is tied to the school's map pin, and within how many metres of it. */
  pinSet: boolean;
  withinMetres: number;
}

// ---- One child's session (2026-12-23) ----------------------------------------------------------------------------------------------------
export interface StudentYearMonth {
  /** "2026-11". */
  month: string;
  /** The school's working days of the month, all of them, and the ones that have gone. */
  total: number;
  gone: number;
  present: number;
  absent: number;
  /** Days of leave: the child did not come, said apart from Absent. */
  leave: number;
  /** Gone days since the child joined with no mark for the child. */
  notTaken: number;
  /** Gone days before the child joined: not theirs. */
  beforeJoining: number;
  percent: number | null;
}

/**
 * A child's attendance for the session: the school's working days of it (the dashboard's number) and the ones gone since it began, the child's present
 * and absent in them, and each month that has begun.
 */
export interface StudentYearSummary {
  student: { id: string; name: string };
  year: string;
  /** The session's first and last day. */
  from: string;
  to: string;
  today: string;
  /** The day the child joined, when it was after the session began; else null. */
  joined: string | null;
  workingDays: { total: number; sofar: number };
  present: number;
  absent: number;
  leave: number;
  notTaken: number;
  beforeJoining: number;
  percent: number | null;
  months: StudentYearMonth[];
}

// ---- A teacher's or a staff member's session (2026-12-23) -------------------------------------------------------------------------------
export interface PersonYearMonth {
  month: string;
  total: number;
  gone: number;
  present: number;
  absent: number;
  leave: number;
  /** Gone days that are not theirs to count: before they joined, no login to mark with, their own off day. */
  notCounted: number;
  percent: number | null;
  /** Of the leave days, the paid ones and the others (only once the school has set its paid leave rule). */
  paidLeave?: number;
  unpaidLeave?: number;
  /** Days they came for half a day, and how many of those took half a day of paid leave. */
  halfDays?: number;
  halvesPaid?: number;
  /** Of the paid days of the month, what half days took, and what the month could still pay. */
  paidFromHalfDays?: number;
  paidLeftInMonth?: number;
}

/** What a half day costs in pay, as a share of a day. */
export type HalfDayCut = 0 | 0.5 | 1;

/** The paid days of leave a year a person has under the school's rule: the days allowed, the paid ones taken, the leave not paid, and the days left; and the rule's limit a month and half day rule. */
export interface PaidLeaveSummary {
  allowed: number;
  used: number;
  unpaid: number;
  left: number;
  /** Of `used`, the days half days took. */
  usedFromHalfDays: number;
  /** The most paid days in one month; null when there is no limit a month. */
  perMonth: number | null;
  halfDays: number;
  halfDayCut: HalfDayCut;
  halfDayUsesLeave: boolean;
}

/** The school's paid leave rule (2026-12-23): paid days a year for teachers, for staff (a role may have its own), and extra days for one person. */
export interface PaidLeaveRule {
  set: boolean;
  teacherDays: number;
  /** The most paid days in one month; null: no limit a month. */
  teacherPerMonth: number | null;
  staffDays: number;
  staffPerMonth: number | null;
  roles: { role: string; days: number; perMonth: number | null }[];
  halfDayCut: HalfDayCut;
  halfDayUsesLeave: boolean;
  extras: { personType: "teacher" | "staff"; personId: string; name: string; days: number }[];
}
export type PaidLeaveRuleInput = Omit<PaidLeaveRule, "set" | "extras"> & { extras: { personType: "teacher" | "staff"; personId: string; days: number }[] };

/** Like a child's, with leave (neither present nor absent) and the days that are not theirs to count, with the reasons for the whole session. */
export interface PersonYearSummary {
  person: { id: string; name: string };
  year: string;
  from: string;
  to: string;
  today: string;
  workingDays: { total: number; sofar: number };
  present: number;
  absent: number;
  leave: number;
  notCounted: number;
  beforeJoining: number;
  noLogin: number;
  off: number;
  percent: number | null;
  /** Null until the school sets a paid leave rule. */
  paidLeave: PaidLeaveSummary | null;
  months: PersonYearMonth[];
}
