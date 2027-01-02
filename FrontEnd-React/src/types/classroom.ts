import type { TeacherDayStatus } from "./attendance";
import type { MarkLogLine } from "./requests";
import type { StudentAddress, StudentGuardian, StudentRow } from "./students";
import type { SpecialDay } from "./timetable";
/** The daily flow of parents and teachers (docs/parent-teacher-flow.md). */

export type CalendarKind = "holiday" | "event";
/** What the calendar draws: its own holidays and events, and the school's special days (their timing, program and money). */
export type CalendarEntryKind = CalendarKind | "special";

/**
 * Who put it on the calendar: the school itself, or the standard list every calendar starts with (Diwali, Republic Day...): a
 * `national` day stays, a `festival` the school may take off and bring back. A `function` is an event of the Events & functions tab (2026-12-07):
 * changed there, not on the calendar.
 */
export type CalendarSource = "school" | "national" | "festival" | "function";

/** A holiday or an event on the school's calendar; `endDate` is the last day (the same as `startDate` for one day). A standard holiday's `id` is its key ("2026-11-08-diwali"). */
export interface CalendarEvent {
  id: string;
  title: string;
  kind: CalendarEntryKind;
  startDate: string;
  endDate: string;
  note: string | null;
  source: CalendarSource;
  /** A special day's own details (kind "special"). */
  special?: SpecialDay;
}

/** What a read of the calendar gives: what is on it, and the standard festivals the school took off in those days. */
export interface CalendarDays {
  items: CalendarEvent[];
  hidden: CalendarEvent[];
  special?: SpecialDay[];
}

export interface CalendarEventInput {
  title: string;
  kind: CalendarKind;
  startDate: string;
  endDate?: string | null;
  note?: string | null;
}

export type LeaveStatus = "pending" | "approved" | "declined" | "cancelled";

/** A parent's leave application for their child, as the parent and the school see it. */
export interface Leave {
  id: string;
  student: { id: string; name: string; admissionNumber: string };
  /** The child's class when it was sent ("Class 5 - A"). */
  label: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  /** "Ravi Verma (Father)". */
  appliedBy: string;
  status: LeaveStatus;
  /** The answer's note to the parent. */
  note: string | null;
  decidedBy: { name: string; role: string } | null;
  decidedAt: string | null;
  /** Who took it back ("Ravi Verma (Father)") and when; null while it stands. */
  cancelledBy?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  /** In the inbox: false when this person may only look (a helper teacher of that class). */
  canDecide?: boolean;
}

/** Which of the leaves a list shows: `new` not answered and not over yet, `late` not answered and over, `all` every one. */
export type LeaveList = "new" | "late" | "all";

/** The leaves nobody has answered: `new` until their last day has passed (the count on the menu and the tabs), `late` after it. */
export interface LeaveCounts {
  new: number;
  late: number;
}

/** The counts of the Leave page's tabs; null: not this person's to see. */
export interface WaitingLeaves {
  students: LeaveCounts | null;
  teachers: LeaveCounts | null;
  staff: LeaveCounts | null;
}

export interface LeaveInput {
  fromDate: string;
  toDate?: string | null;
  reason: string;
}

/** `half_day` (2026-12-18): came and went home early; a child's line then says for how many periods they were there. */
export type AttendanceStatus = "present" | "absent" | "late" | "half_day" | "leave";

/** A post a teacher holds in a class. */
export type ClassPost = "class_teacher" | "mother_teacher" | "helper_teacher";

/** One of my classes: the post I hold there (null: I only teach there) and the subjects I teach there. */
export interface MyClassRef {
  classId: string;
  sectionId: string | null;
  label: string;
  post: ClassPost | null;
  subjects: string[];
}

/** My class: the one opened, with its teachers and its students (rows as on the school's Students page). */
export interface MyClassRoster extends MyClassRef {
  /** My post there takes its attendance. */
  takesAttendance?: boolean;
  /** The class teacher of the class (the Mother teacher where `post` says the week is kept that way). */
  classTeacher: { id: string; name: string } | null;
  helper: { id: string; name: string } | null;
  /** The week is kept the Mother teacher way (a helper is then told their class's Mother teacher, not "Class teacher"). */
  motherWay?: boolean;
  students: StudentRow[];
}

/** `GET /classroom/my-class`: every class I hold or teach, and the one asked for. */
export interface MyClassData {
  classes: MyClassRef[];
  open: MyClassRoster | null;
}

/**
 * One student of one of my classes, as their window in My class shows them: no Aadhaar, category, fees or documents. The address, the health
 * notes and the parents' phones come only for a class I hold a post in.
 */
export interface MyClassStudent extends StudentRow {
  bloodGroup?: string | null;
  address?: StudentAddress;
  emergencyMobile?: string | null;
  medicalNotes?: string | null;
  /** The primary parent first. */
  guardians: (Pick<StudentGuardian, "name" | "relation" | "isPrimary"> & Partial<Pick<StudentGuardian, "mobile" | "alternateMobile" | "occupation">>)[];
}

/** `GET /classroom/my-class/search`: a student of one of my classes, as the search on a teacher's home says them. */
export interface MyFoundStudent {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  classId: string;
  sectionId: string | null;
  classLabel: string;
}

/** `GET /classroom/my-class/attendance`: who came in one of my classes on a day, to look at. */
export interface MyClassAttendance {
  classId: string;
  sectionId: string | null;
  label: string;
  date: string;
  holiday: { title: string } | null;
  /** A day the school does not run. */
  closed?: boolean;
  saved: boolean;
  counts: Record<AttendanceStatus, number>;
  total: number;
  /** `status` null: no mark was made. */
  students: { id: string; name: string; admissionNumber: string; rollNumber: number | null; status: AttendanceStatus | null }[];
}

/** `GET /classroom/my-class/teachers-attendance`: when the teachers of a class I hold a post in came on a day. */
export interface MyClassTeachersAttendance {
  classId: string;
  sectionId: string | null;
  label: string;
  date: string;
  holiday: { title: string } | null;
  teachers: { teacherId: string; name: string; subjects: string[]; post: ClassPost | null; status: TeacherDayStatus; checkedInTime: string | null; lateByMinutes: number | null }[];
}

/** A child's leave as the attendance sheet says it: from which day to which, why, and who asked or entered it. */
export interface SheetLeave {
  id: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  appliedBy: string;
  /** "pending": a parent asked and nobody has answered yet. */
  status: "approved" | "pending";
  /** The school entered it and this person may take it away. */
  removable: boolean;
}

/** A leave a teacher or the school enters for a child. */
export interface RecordLeaveInput extends LeaveInput {
  studentId: string;
}

/** One of a teacher's own classes (their home): class teacher of it, and/or the subjects they teach in it. */
export interface MyClass {
  classId: string;
  sectionId: string | null;
  label: string;
  isClassTeacher: boolean;
  /** Its class teacher here is the Mother teacher: the class's week is kept that way. */
  isMotherTeacher?: boolean;
  /** The helper teacher of this Pre-Primary class (2026-12-03): takes its attendance like the class teacher. */
  isHelper?: boolean;
  /** Only when the school took Take attendance from their post here (Permissions): they may only look, or not even that. */
  attendance?: "see" | "none";
  /** Its class teacher is away today and the school gave this teacher the class's attendance for today (2026-11-24); missing from an older server. */
  coversToday?: boolean;
  subjects: { id: string; name: string }[];
}

/** A class's (or section's) day of attendance, as the class teacher takes it. */
export interface AttendanceSheet {
  classId: string;
  sectionId: string | null;
  label: string;
  date: string;
  holiday: { title: string } | null;
  saved: boolean;
  markedBy: { name: string; role: string } | null;
  /** The class teacher of the class or section this year (2026-11-23); null when nobody is, missing from an older server. */
  classTeacher?: { id: string; name: string } | null;
  /** The week is kept the Mother teacher way, so `classTeacher` is the class's Mother teacher. */
  motherWay?: boolean;
  /** The class's own counts: of every child, whatever a search left in `students`. */
  counts: Record<AttendanceStatus, number>;
  /** How many children the class or section has (a search narrows `students`, never this); missing from an older server. */
  total?: number;
  /** `position`: the child's place in the whole class (1 is the first); missing from an older server. */
  /** `unmarked`: the day was saved with no mark for this child (they joined after it); `status` is then only where the sheet starts them. */
  students: { id: string; name: string; admissionNumber: string; rollNumber: number | null; position?: number; status: AttendanceStatus; reason: string | null; periods?: number; unmarked?: true; leave?: SheetLeave }[];
  /** Leave of this class's children that starts after today (only for a person who may see leave). */
  upcomingLeaves?: (SheetLeave & { studentId: string; name: string })[];
  /** This person may enter a leave for a child of the class. */
  canRecordLeave?: boolean;
  /** This person may hand this day to another teacher (today or a day to come): whom it is with now. */
  handOver?: { given: AttendanceGiven | null };
}

/** Whom a day's attendance is handed to; `until`: the last day, when it runs beyond that day. */
export interface AttendanceGiven {
  id: string;
  name: string;
  until?: string | null;
}

/** A day of a class's attendance, to hand to another teacher: whom it is with, and who can be chosen. */
export interface AttendanceAccess {
  classId: string;
  sectionId: string | null;
  label: string;
  date: string;
  classTeacher: { id: string; name: string } | null;
  given: AttendanceGiven | null;
  teachers: { id: string; name: string }[];
}

/** `teacherId` null takes it back; `toDate`: the last day, when it is for more than one. */
export interface AttendanceAccessInput {
  classId: string;
  sectionId: string | null;
  date: string;
  toDate?: string;
  teacherId: string | null;
}

export type AttendanceTally = Record<AttendanceStatus, number> & { days: number; percent: number | null };

/** A child's attendance for their parent: the days of a month, that month's tally and the year's. */
export interface ChildAttendance {
  month: string;
  days: { date: string; status: AttendanceStatus; reason?: string | null; periods?: number }[];
  monthTally: AttendanceTally;
  year: AttendanceTally;
}

/** A chapter of a subject in a class (docs/teaching-progress.md), in the list's order. */
export interface Chapter {
  id: string;
  name: string;
  done: boolean;
  /** The day it is to be finished by, or null. Late: that day is gone and it is not finished. */
  plannedOn: string | null;
  late: boolean;
}

/** A chapter as the Chapters window holds it while it is open (`plannedOn` "" for none; no `id` for a new one). */
export interface ChapterDraft {
  /** The row's own key while the window is open. */
  key: number;
  id?: string;
  name: string;
  done: boolean;
  plannedOn: string;
}

/** A list a subject's chapters can be copied from: another section, or an earlier year. */
export interface ChapterSource {
  id: string;
  label: string;
  chapters: { name: string; plannedOn: string | null }[];
}

/** Whether and when (India, "16:00") teachers who have not written the diary are reminded. */
export interface ClassworkReminder {
  enabled: boolean;
  time: string;
}

/** A class's diary of a day: every subject of the class, the ones the teacher may write, and what was written. */
/** The half of a day's diary a photo belongs to. */
export type DiaryPart = "taught" | "homework";
/** A photo (or PDF) saved with a day's diary; its bytes are asked for when it is opened. */
export interface DiaryFile {
  id: string;
  part: DiaryPart;
  name: string;
  contentType: string;
  size: number;
  /** Theirs to take off until then (ISO): who added it, for 15 minutes. */
  changeableUntil?: string;
}
/** One half of a written day: something is given in it, and until when the person looking may still change it on their own. */
export interface DiaryHalf {
  given: boolean;
  /** When it was first given (ISO), a photo too; absent while it is empty. */
  givenAt?: string;
  /** The school's report only: who gave it, when it was not the row's teacher (two teachers of one subject share its diary). */
  by?: string;
  changeableUntil?: string;
}
/** "Scan from phone": the code the computer shows, and what has come to it. */
export interface PhoneUploadCode {
  id: string;
  link: string;
  expiresInSeconds: number;
}
export interface PhoneUploadStatus {
  status: "waiting" | "uploaded";
  expiresInSeconds: number;
  file: { name: string; contentType: string; size: number } | null;
}
/** What the phone that scanned the code is told. */
export interface PhoneUploadPage {
  status: "waiting" | "uploaded";
  schoolName: string;
  expiresInSeconds: number;
}

export interface DiaryDay {
  classId: string;
  sectionId: string | null;
  label: string;
  date: string;
  subjects: {
    subjectId: string;
    subjectName: string;
    canWrite: boolean;
    chapters: Chapter[];
    /** The homework can still be written (2026-12-08: until the next school day begins; class work any time). Missing from an older server: yes. */
    homeworkOpen?: boolean;
    /** `writtenAt` is when it was first written, `editedAt` when it was last changed (ISO). */
    entry: { id?: string; /** How many times it was changed. */ changes?: number; halves?: Record<DiaryPart, DiaryHalf>; taught: string; homework: string; chapterId: string | null; writtenBy: { name: string; role: string }; writtenAt: string; editedAt: string; files?: DiaryFile[] } | null;
  }[];
}

/** Whose day of class work is asked for: what the teacher teaches, their own class, or the whole school. */
export type DayDiaryView = "mine" | "class" | "school";

/** One subject of one class on one day: who takes it, when, and what was written (docs/teaching-progress.md). */
export interface DayDiaryItem {
  classId: string;
  sectionId: string | null;
  classLabel: string;
  subjectId: string;
  subjectName: string;
  teacherId: string | null;
  teacherName: string | null;
  /** The teacher was marked absent, or is on leave, that day. */
  teacherAway: "absent" | "leave" | null;
  times: { start: string; end: string }[];
  /** The class has this subject that day, so its class work is expected. */
  due: boolean;
  /** The subject's last period of the day has ended (a past day: always). Until then, nothing written is "Not yet", not "Not written". */
  over: boolean;
  canWrite: boolean;
  chapters: Chapter[];
  homeworkOpen?: boolean;
  entry: DiaryDay["subjects"][number]["entry"];
}

export interface DayDiary {
  date: string;
  holiday: string | null;
  items: DayDiaryItem[];
}

/** A test of a class: its subject, day, topic and marks out of; how many marks are entered and their average percentage. */
export interface ClassTestItem {
  id: string;
  subjectId: string;
  subjectName: string;
  date: string;
  topic: string;
  maxMarks: number;
  /** Marks entered for the children in the class now. */
  marked: number;
  /** Any marks at all, also a child's who has left: such a test is not taken away. Missing from an older server. */
  hasMarks?: boolean;
  average: number | null;
  /** A test still to be held whose day is no longer a school day: the holiday's name, or "Weekly off". */
  holiday?: string | null;
  canWrite: boolean;
  /** The day, topic and size may still be changed: no marks in and the day has not passed. */
  detailsOpen?: boolean;
}

/** A test in the list across classes (the Class tests tab of Result): its class, who set it and how many children the class has. */
export interface ClassTestRow extends ClassTestItem {
  classId: string;
  sectionId: string | null;
  label: string;
  by: string;
  children: number;
}

/** What a teacher may set a test for: a class and the subjects of it they may write. */
export interface TestUnit {
  classId: string;
  sectionId: string | null;
  label: string;
  subjects: { id: string; name: string }[];
}

export interface ClassTestDetail extends ClassTestItem {
  label: string;
  /** The teacher who set it. Missing from an older server. */
  by?: string;
  /** The caller writes marks here: the subject's teacher, or the school admin once marks are in. Missing from an older server: `canWrite`. */
  canMark?: boolean;
  /** `locked`: marks given more than 15 minutes ago, or by someone else (docs/requests.md). */
  students: { id: string; name: string; admissionNumber: string; rollNumber: number | null; marks: number | null; absent: boolean; locked?: boolean; changeableUntil?: string; history?: MarkLogLine[] }[];
}

export interface ChildDiary {
  date: string;
  entries: { subjectName: string; chapter: { number: number; name: string; done: boolean } | null; taught: string; homework: string; writtenBy: string }[];
  /** How far each subject with chapters is, and the chapter going on. */
  progress: { subjectName: string; total: number; done: number; current: { number: number; name: string } | null }[];
}

export interface ChildTests {
  upcoming: { id: string; subjectName: string; date: string; topic: string; maxMarks: number; holiday?: string | null }[];
  results: { id: string; subjectName: string; date: string; topic: string; maxMarks: number; marks: number | null; absent: boolean; percent: number | null }[];
  average: number | null;
}

// ---- Teachers of my class who are away (2026-12-03) -------------------------------------------------------------------------------

export type AwayToday = "absent" | "leave" | "not_in";

/** A teacher of the class who is not here today, or has leave asked or approved ahead. Never the reason. */
export interface AwayTeacher {
  teacherId: string;
  name: string;
  subjects: string[];
  today: { status: AwayToday; periods: { period: number; start: string; end: string; subjectName: string; substitute: string | null }[] } | null;
  leaves: { fromDate: string; toDate: string; status: "pending" | "approved" }[];
}

/** `GET /classroom/my-class/teachers-away`: one entry for each class the teacher holds a post in. */
export interface AwayClass {
  classId: string;
  sectionId: string | null;
  label: string;
  teachers: AwayTeacher[];
}

/** A chapter with how far it is, as teaching progress sends it. */
export interface ProgressChapter extends Chapter {
  number: number;
  completedOn: string | null;
}

/** One subject of one class with its chapters (`GET /classroom/progress`, docs/teaching-progress.md > Syllabus). */
export interface SubjectProgress {
  classId: string;
  sectionId: string | null;
  classLabel: string;
  subjectId: string;
  subjectName: string;
  teacherId: string | null;
  teacherName: string | null;
  chapters: ProgressChapter[];
  /** How many chapters are past their planned day. */
  late: number;
  /** The chapter the class diary taught last, while it is not finished. */
  current: { number: number; name: string } | null;
}

// ---- Subject targets (docs/teaching-progress.md > Targets) ---------------------------------------------------------------------------
/** The words a teacher picks for when a target falls; not tied to the exam timetable. */
export type TargetWhen = "before_month_end" | "month_end" | "before_quarterly_exam" | "before_half_yearly_exam" | "before_annual_exam";

/** One target: which chapters (and their names, in order from `from`, "" for one not named), by which date, and when that is in words. */
export interface TargetLine {
  id: string;
  /** How many: all that a target written before 2026-12-30 says. */
  chapters: number;
  from?: number;
  to?: number;
  names?: string[];
  by: string;
  when: TargetWhen;
}

/** One subject of a class with its targets. `mine`: the signed-in teacher teaches it (and writes its targets). */
export interface SubjectTargets {
  classId: string;
  sectionId: string | null;
  classLabel: string;
  subjectId: string;
  subjectName: string;
  teacherName: string | null;
  mine: boolean;
  setBy: { name: string; at: string } | null;
  /** The chapters of the subject's syllabus: how many are done, how many there are, and their names in order ("" for one not named). */
  topicsDone: number;
  topicsTotal: number;
  syllabus?: string[];
  lines: TargetLine[];
}

/** Who wrote a note: a teacher (`role` null), or the school ("School admin", "Principal", 2026-12-30). */
export interface FeedbackAuthor {
  name: string;
  role?: string | null;
}

/** An answer under a note (2026-12-30): the class teacher's, the school's, a teacher's it went to. */
export interface FeedbackReply {
  id: string;
  text: string;
  createdAt: string;
  author: FeedbackAuthor;
  mine: boolean;
}

/** A note about a child (docs/feedback.md): a teacher's or the school's; the school reads it on the student's page. */
export interface FeedbackNote {
  id: string;
  text: string;
  createdAt: string;
  author: FeedbackAuthor;
  /** The subject teachers the school's note also went to. */
  sharedWith?: string[];
  replies?: FeedbackReply[];
  /** Written by the signed-in person. */
  mine: boolean;
}

/** One note in the school's Feedback Inbox: with the child and the class they were in when it was written. */
export interface FeedbackInboxItem {
  id: string;
  text: string;
  createdAt: string;
  author: FeedbackAuthor;
  student: { id: string; name: string };
  classLabel: string;
  sharedWith?: string[];
  replies?: FeedbackReply[];
}

export interface FeedbackInboxPage {
  items: FeedbackInboxItem[];
  more: boolean;
}

/** The school's note, saved: with the class teachers it went to (none: only the school reads it until the class has one). */
export interface SavedSchoolFeedback extends FeedbackNote {
  classTeachers: string[];
}

/** The teachers of a child's class, for the school to choose whom its note also goes to. */
export interface FeedbackTeachers {
  classTeacher: { id: string; name: string } | null;
  teachers: { id: string; name: string; subjects: string[] }[];
}

/** The Feedback Inbox's filters: one class, and who wrote it ("school" or a teacher's id). */
export interface FeedbackInboxFilter {
  classId?: string;
  by?: string;
}

export interface FeedbackList {
  canSeeAll: boolean;
  items: FeedbackNote[];
}

export interface TargetsList {
  classes: { classId: string; sectionId: string | null; label: string }[];
  rows: SubjectTargets[];
}
