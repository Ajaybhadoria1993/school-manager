/** The shapes of the Subjects, Staff (teachers) and Timetable APIs (backend/src/main/{subjects,staff,timetable}). */
import type { ClassPost } from "./classroom";
import type { ExamDay } from "./exams";

export type SubjectCategory = "academic" | "activity";

export interface Subject {
  id: string;
  name: string;
  code: string | null;
  category: SubjectCategory;
  isActive: boolean;
  /** How many classes or sections study it this year. */
  sections: number;
}

/** A class with the subjects it studies (its sections together): the Subjects page. */
export interface ClassSubjects {
  id: string;
  name: string;
  subjects: Omit<Subject, "sections">[];
}

export interface SubjectInput {
  name: string;
  code?: string | null;
  category?: SubjectCategory;
}

export interface QuickAddSubjectsResult {
  created: Subject[];
  skipped: string[];
}

// ---- The school's timings ------------------------------------------------------------------------------------------------------

export type SlotKind = "period" | "lunch" | "break";
export type ScheduleScope = "all" | "only" | "except";

/** One row of a day: times as "08:30". */
export interface Slot {
  kind: SlotKind;
  label: string;
  start: string;
  end: string;
  /** A period cut short by a lunch or a break: the minutes it is meant to have, so it is not read back as a time of its own. */
  fullMinutes?: number;
}

export interface Schedule {
  id: string;
  name: string;
  days: number[];
  scope: ScheduleScope;
  classIds: string[];
  /** A department's own timing (its classes are the department's); null for the whole school's or one for named classes. */
  departmentId: string | null;
  /** None for a department's holiday. */
  slots: Slot[];
  periods: number;
}

/**
 * `PUT /timetable/school-day`: a week in one save. For the whole school the rows of every day that has school (a day not sent is a
 * holiday); for a department (`departmentId`) every day of its week, a holiday sent with no rows.
 */
export interface SchoolDayInput {
  departmentId?: string | null;
  days: { day: number; slots: Slot[] }[];
  /**
   * Whole school only (2026-12-19): the days other classes' and departments' timings are to have, each with its rows (a ticked one follows the
   * school's times; a department is given the school's new usual days); saved and checked for clashes together with the school's week. A timing
   * sent with no day is taken away.
   */
  retimed?: { id: string; days: { day: number; slots: Slot[] }[] }[];
  /** Take out the lessons that would lose their period (2026-12-25: asked first, after the server listed them with SCHEDULE_IN_USE). */
  removeLessons?: boolean;
}

/**
 * Filled periods a timing change would lose, as the server lists them (SCHEDULE_IN_USE, LESSONS_IN_REMOVED_PERIODS; 2026-12-25): one line a class
 * ("Class 3: Monday and Wednesday P7 English, P8 Social Science"), how many periods in all, and the classes.
 */
export interface LostPeriods {
  lines: string[];
  count: number;
  units: string[];
}

/** One of the two lessons of a clash a change of the timings would make, with the hours it would have. */
export interface ClashLesson {
  /** Null for a lesson of the school's other medium, which is changed there. */
  classId: string | null;
  sectionId: string | null;
  label: string;
  period: number | null;
  subjectId: string | null;
  subjectName: string;
  start: string;
  end: string;
  /** The teachers who could take it; null when the teacher cannot be changed here. */
  free: { id: string; name: string }[] | null;
  /** The week whose own timetable holds it: the week a change of its teacher is saved in. */
  week: number;
}

/** A teacher (or a room) who would be in two places (`TIMETABLE_CLASHES` of a timing save, in `details`). */
export interface TimingClash {
  code: string;
  day: number;
  /** The first week they meet in (1 to 4). */
  week: number;
  /** The academic year's name when it is not the running one, else null. */
  year: string | null;
  who: string;
  lessons: ClashLesson[];
}

/** `PUT /timetable/lesson-teacher`: one period of one lesson is given to another teacher. */
export interface LessonTeacherInput {
  classId: string;
  sectionId: string | null;
  week: number;
  day: number;
  period: number;
  subjectId: string;
  teacherId: string;
}

/**
 * `PUT /timetable/class-day`: the days that are a class's own (more or fewer periods; a holiday is a day with no rows). Every other day
 * follows the school's (or the department's) timing; no days at all sets the class back to following it. `removeLessons` agrees to take
 * the lessons out of the periods the class will no longer have (the server refuses with LESSONS_IN_REMOVED_PERIODS without it).
 */
export interface ClassDayInput {
  classId: string;
  days: { day: number; slots: Slot[] }[];
  removeLessons?: boolean;
}

export interface ScheduleInput {
  name: string;
  days: number[];
  scope: ScheduleScope;
  classIds: string[];
  slots: Slot[];
}

// ---- What each class studies ---------------------------------------------------------------------------------------------------

export interface AllotmentRow {
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  category: SubjectCategory;
  subjectActive: boolean;
  periodsPerWeek: number;
  blockSize: number;
  teacherId: string | null;
  teacherName: string | null;
  /** The backup teachers in order (priority 2, 3...): they manage the subject when the main teacher cannot come. */
  backups: { id: string; name: string }[];
  group: string | null;
}

export interface AllotmentUnit {
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  label: string;
  academicYear: { id: string; name: string };
}

export interface AllotmentView {
  unit: AllotmentUnit;
  rows: AllotmentRow[];
  siblings: { id: string; name: string }[];
  /** The unit's class teacher this year, null when nobody is: said before another teacher is put in their place. */
  classTeacher: { id: string; name: string } | null;
  totals: { periods: number; available: number | null };
}

/** The unit a request is about: a section, or a class that has none (`sectionId` null). */
export interface UnitRef {
  classId: string;
  sectionId: string | null;
}

export interface AllotmentInput {
  subjectId: string;
  periodsPerWeek: number;
  blockSize: number;
  teacherId: string | null;
  group: string | null;
}

export interface SaveAllotmentsInput extends UnitRef {
  rows: AllotmentInput[];
  alsoSections?: string[];
  withTeachers?: boolean;
}

// ---- A class's weekly timetable ------------------------------------------------------------------------------------------------

export interface Lesson {
  subjectId: string;
  /** Null: the teacher the class's subject list names. */
  teacherId: string | null;
  room: string | null;
}

export interface GridCell {
  day: number;
  period: number;
  lessons: Lesson[];
}

export interface Issue {
  level: "error" | "warning";
  code: string;
  message: string;
  day?: number;
  period?: number;
  subjectId?: string;
  teacherId?: string;
}

export interface GridDay {
  day: number;
  name: string;
  slots: { kind: SlotKind; label: string; start: string; end: string; period: number | null }[];
}

export interface GridAllotment {
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  category: SubjectCategory;
  periodsPerWeek: number;
  blockSize: number;
  teacherId: string | null;
  group: string | null;
}

export interface GridTeacher {
  id: string;
  name: string;
  isActive: boolean;
  offDays: number[];
  maxPerDay: number | null;
  maxPerWeek: number | null;
  subjectIds: string[];
}

/** A class's timetable by week (2026-12-06): Week 1 is its own timetable, Weeks 2 to 4 follow it until they are given one of their own. */
export interface GridWeek {
  week: number;
  own: boolean;
}

export interface GridView {
  /** The week this is for (1 to 4) and which weeks have a timetable of their own; missing from an older server (always Week 1). */
  week?: number;
  weeks?: GridWeek[];
  unit: AllotmentUnit;
  exists: boolean;
  status: "draft" | "published";
  publishedAt: string | null;
  updatedAt: string | null;
  days: GridDay[];
  cells: GridCell[];
  allotments: GridAllotment[];
  teachers: GridTeacher[];
  busy: { day: number; period: number; teacherId: string | null; room: string | null; where: string; subjectName: string }[];
  load: { teacherId: string; perDay: Record<string, number>; week: number }[];
  issues: Issue[];
  stats: { total: number; filled: number; free: number; placed: Record<string, number> };
  /** The unit's class teacher (in a Pre-Primary class, the mother teacher put on its periods); missing from an older server. */
  classTeacher?: { id: string; name: string } | null;
  /** How the week is kept ("mother": a Pre-Primary class's Mother teacher way) and its helper teacher; missing from an older server. */
  style?: "subjects" | "mother";
  helper?: { id: string; name: string } | null;
  /** The periods given to another teacher for one date, from today (2026-12-10); missing from an older server. */
  oneDay?: OneDayChange[];
  /** The dates a teacher of the class is on leave (2026-12-31): the periods of this week's dates, and each leave from its first day to its last; missing from an older server. */
  leaves?: { periods: ClassLeavePeriod[]; spans: ClassLeaveSpan[] };
}

/** A period of the class on one date whose teacher is on leave. */
export interface ClassLeavePeriod {
  date: string;
  period: number;
  subjectId: string;
  /** The teacher the timetable has there. */
  teacherId: string;
  /** Who is on leave: that teacher, or the one the period was given to for that date. */
  name: string;
  /** Who the school put in for them, or nobody yet. */
  substitute: string | null;
}

export interface ClassLeaveSpan {
  teacherId: string;
  name: string;
  from: string;
  to: string;
}

/** One period of one date given to another teacher; the week stays as it is. */
export interface OneDayChange {
  id: string;
  date: string;
  period: number;
  subjectId: string;
  teacher: { id: string; name: string };
}

/**
 * What the school answered when it gave a saved lesson to another teacher, sent with Save. `always`: the new teacher is the subject's main
 * teacher, in every period. `period`: only the periods the cells name; `topics` lets them write the subject's exam chapters too.
 */
export interface TeacherChange {
  subjectId: string;
  teacherId: string;
  previousTeacherId: string;
  /** `week` (2026-12-25): only in Week 1; the weeks that follow it keep the teacher they had. */
  /** `all` (2026-12-25): every week, the weeks with a timetable of their own too (what they had in that period is replaced). */
  scope: "always" | "period" | "week" | "all";
  topics: boolean;
}

export interface AutofillAnswer {
  cells: GridCell[];
  issues: Issue[];
  stats: GridView["stats"];
  unplaced: { subjectId: string; subjectName: string; missing: number }[];
  dropped: number;
  seed: number;
}

export interface CopyInput extends UnitRef {
  toSections: string[];
  replace?: boolean;
}

export interface CopyAnswer {
  results: { sectionId: string; label: string; status: "copied" | "skipped"; copied: number; reason?: string; left: { day: number; period: number; reason: string }[] }[];
}

export interface TeacherWeek {
  teacher: { id: string; name: string; isActive: boolean; offDays: number[]; maxPerDay: number | null; maxPerWeek: number | null };
  lessons: {
    day: number;
    period: number;
    start: string;
    end: string;
    classId: string;
    sectionId: string | null;
    label: string;
    subjectId: string;
    subjectName: string;
    room: string | null;
    published: boolean;
  }[];
  teaches: { classId: string; sectionId: string | null; label: string; subjectId: string; subjectName: string; periodsPerWeek: number }[];
  perDay: Record<string, number>;
  week: number;
  /** The rows of their timetable: each period of the classes they teach, by time ("09:35"); and the days those classes come. */
  times?: { start: string; end: string; periods: number[] }[];
  days?: number[];
  /** The week of the month shown (1 to 4), and the one today is in (null in a year that is over). */
  shownWeek?: number;
  currentWeek?: number | null;
  /** The periods given to them for a date only, today and the days to come (2026-12-26): shown on the box in the week tab of the date. */
  oneDays?: { id: string; date: string; day: number; period: number; start: string; end: string; classId: string; sectionId: string | null; label: string; subjectName: string; absentName: string }[];
}

export interface ReplaceTeacherInput {
  withTeacherId: string;
  deactivate?: boolean;
  /** Only with `deactivate`: the other boards / branches they leave with it. */
  alsoLeave?: string[];
}

// ---- The set-up at a glance ----------------------------------------------------------------------------------------------------

export interface OverviewUnit {
  classId: string;
  sectionId: string | null;
  label: string;
  className: string;
  hasTiming: boolean;
  subjects: number;
  periodsToPlace: number;
  periodsAvailable: number | null;
  withoutTeacher: number;
  status: "none" | "draft" | "published";
  filled: number;
  total: number;
  errors: number;
  warnings: number;
}

export interface TimingSummary {
  id: string;
  name: string;
  days: number[];
  scope: ScheduleScope;
  classNames: string[];
  periods: number;
  start: string | null;
  end: string | null;
  lunch: { start: string; end: string } | null;
}

/** What the school has done so far, over all its classes (the list's filter does not change it). */
export interface OverviewSummary {
  units: number;
  withSubjects: number;
  withTiming: number;
  none: number;
  draft: number;
  published: number;
}

export interface OverviewQuery {
  search?: string;
  status?: "all" | "none" | "draft" | "published";
}

export interface TimetableOverview {
  academicYear: { id: string; name: string } | null;
  counts: { subjects: number; teachers: number; timings: number };
  summary: OverviewSummary;
  timings: TimingSummary[];
  units: OverviewUnit[];
}

export interface PublishedUnits {
  units: { classId: string; sectionId: string | null; label: string }[];
}

/**
 * What a class's workspace says to the title row of its page (2026-11-13, so that the toolbar of the class is one line): whether the week has
 * changes that are not saved, how many periods have a lesson of how many, and that the school has no teacher to pick from.
 */
export interface ClassWeekStatus {
  dirty: boolean;
  filled: number;
  total: number;
  noTeacher: boolean;
  /** The subjects of the week on screen (its list and the ones put in, not saved yet), and how many of them nobody teaches (2026-11-23). */
  subjects?: number;
  withoutTeacher?: number;
}

// ---- Special days and the day's arrangement (2026-11-22) --------------------------------------------------------------------------------

/** One day with a timing of its own (a PTM, a half day): for the whole school (`classIds` empty) or some classes; no rows is no classes that day. */
export interface SpecialDay {
  id: string;
  /** "2026-11-28": the first day. */
  date: string;
  /** The last day (2026-11-23: days in a row); the first day for a single one. */
  endDate: string;
  title: string;
  classIds: string[];
  classNames: string[];
  slots: Slot[];
  /** What happens besides (or instead of) the classes (2026-12-04). */
  activity?: SpecialProgram | null;
  /** For the parents: the dress, what to bring. */
  note?: string | null;
}

export interface SpecialProgram {
  name: string;
  start: string;
  end: string;
}

export interface SpecialDayInput {
  date: string;
  /** Left out: one day. */
  endDate?: string;
  title: string;
  classIds: string[];
  slots: Slot[];
  activity?: SpecialProgram | null;
  note?: string | null;
}

/** Why a teacher is on the arrangement page: marked Absent or Leave, or (today) not checked in yet. */
export type AwayStatus = "absent" | "leave" | "not_in" | "arrived";

export interface FreeTeacher {
  id: string;
  name: string;
  /** Periods they have that day already. */
  today: number;
  /** As many periods that day as they can take. */
  full: boolean;
  /** They are in (marked present) that day. */
  in: boolean;
}

export interface ArrangementLesson {
  classId: string;
  sectionId: string | null;
  label: string;
  period: number;
  start: string;
  end: string;
  subjectId: string;
  subjectName: string;
  substitute: { id: string; name: string } | null;
  free: FreeTeacher[];
  /** When the teacher who was away has come (2026-11-24): who had the class and for how many minutes; empty while the period is going on. Missing from an older server. */
  taken?: { name: string; minutes: number }[];
  /** The teacher has come while the substitute is taking this period: the school may let her take the rest. Missing from an older server. */
  canTakeBack?: boolean;
}

/** A class the away teacher is the class teacher of (2026-11-24): who takes its student attendance that day, and who can (a teacher with a period in it that day, the earliest first). */
export interface ArrangementAttendance {
  classId: string;
  sectionId: string | null;
  label: string;
  /** Who takes it; `until` is the last day when it runs on through the class teacher's leave (2026-11-24); null or missing: that day only. */
  cover: { id: string; name: string; until?: string | null } | null;
  /** The last day of her approved leave, when it goes on beyond this day (an Assign here covers up to it); null or missing otherwise. */
  leaveUntil?: string | null;
  options: { id: string; name: string; period: number }[];
}

export interface ArrangementDay {
  date: string;
  /** The date is today (the teachers who have not checked in yet are listed only then). */
  today: boolean;
  /** Today or a day to come: the arrangement can be made; a day that is over is only read. */
  editable: boolean;
  holiday: string | null;
  /** `attendance`: the classes the teacher is the class teacher of; missing from an older server. */
  /** `arrived` (2026-11-24): she came after a substitute was put in; `arrivedAt` is when ("09:35"). */
  away: { teacher: { id: string; name: string }; status: AwayStatus; arrivedAt?: string | null; lessons: ArrangementLesson[]; attendance?: ArrangementAttendance[] }[];
}

/** The teacher who was away takes the rest of a period back from the substitute (2026-11-24). */
export interface HandBackInput {
  date: string;
  classId: string;
  sectionId: string | null;
  period: number;
  absentTeacherId: string;
}

/** Who takes a class's student attendance on a day its class teacher is away (`coverTeacherId` null takes it away). */
export interface AttendanceCoverInput {
  date: string;
  classId: string;
  sectionId: string | null;
  absentTeacherId: string;
  coverTeacherId: string | null;
}

export interface ArrangementInput {
  date: string;
  classId: string;
  sectionId: string | null;
  period: number;
  absentTeacherId: string;
  substituteTeacherId: string | null;
}

// ---- My class's timetable (2026-12-03) ------------------------------------------------------------------------------------------

/** A week as it is only looked at: its days, lessons, and the names of the subjects and teachers in it. */
export interface WeekToShow {
  days: GridDay[];
  cells: GridCell[];
  allotments: Pick<GridAllotment, "subjectId" | "subjectName" | "teacherId">[];
  teachers: Pick<GridTeacher, "id" | "name">[];
}

/** Today in a class: `off` says why there are no classes; `special` names today's own timing (a PTM, a half day). */
export interface MyClassToday {
  date: string;
  /** Monday is 1, Sunday is 7. */
  day: number;
  off: string | null;
  special: string | null;
  slots: GridDay["slots"];
  lessons: {
    period: number;
    subjectId: string;
    subjectName: string;
    teacherId?: string | null;
    teacherName: string | null;
    /** Put in by the school because that teacher is away; `until`: the teacher came back and took the rest from then. */
    substitute?: { name: string; until: string | null };
  }[];
}

/** `GET /timetable/my-class`: a class the teacher holds a post in. `week` and `today` are null until the school publishes the timetable. */
export interface MyClassTimetable {
  classId: string;
  sectionId: string | null;
  label: string;
  post: ClassPost;
  classTeacher: { id: string; name: string } | null;
  helper: { id: string; name: string } | null;
  motherWay: boolean;
  week: WeekToShow | null;
  subjects: { subjectId: string; name: string; teacherName: string | null; periods: number; days: number[] }[];
  today: MyClassToday | null;
  examDays: ExamDay[];
  /** The Monday of the week, and its periods whose teacher is on leave (2026-12-31); missing from an older server. */
  weekFrom?: string;
  leaves?: ClassLeavePeriod[];
}

// ---- A teacher's own periods (2026-12-03) ---------------------------------------------------------------------------------------

export interface MyLesson {
  classId: string;
  sectionId: string | null;
  label: string;
  subjectName: string;
  start: string;
  end: string;
  /** They are the class's helper then. */
  helper?: true;
  /** Today: put on them because this teacher is away. */
  inPlaceOf?: string;
  /** Today: who the school put in for it, as they are away. */
  takenBy?: string;
  /** The class writes this exam that day: there is no regular lesson (2026-12-03). */
  exam?: string;
}

/** A class of mine writing an exam that day. */
export interface MyExamClass {
  classId: string;
  sectionId: string | null;
  label: string;
  names: string[];
  startTime: string;
  endTime: string;
  reportTime: string | null;
  papers: { subject: string; startTime: string; endTime: string }[];
}

/** My exam duty on a day: the room and its time. */
export interface MyDayDuty {
  examId: string;
  examName: string;
  room: string;
  startTime: string;
  endTime: string;
  reportTime: string | null;
  with: string[];
}

/** A row of the teacher's day: a period (with no lesson, they are free) or a break. */
export interface MyRow {
  kind: SlotKind;
  label: string;
  start: string;
  end: string;
  period: number | null;
  lessons: MyLesson[];
}

/** When the teachers of each department come and leave (`GET /timetable/teacher-timings`); `timing` null: the school's time. */
export interface TeacherTimings {
  school: { start: string; end: string } | null;
  /** The days the school has. */
  days: number[];
  /** `classHours`: when the department's classes are at school each day; the window warns against it. */
  departments: {
    departmentId: string;
    name: string;
    classCount: number;
    timing: { start: string; end: string; days: number[] } | null;
    classHours?: { day: number; start: string; end: string }[];
    /** Each day's first and last lesson that has a teacher: the teacher timing may not leave them outside (2026-12-24). */
    lessonHours?: LessonHours[];
  }[];
}

export interface LessonHours {
  day: number;
  /** `week` (2026-12-25): the week (2 to 4) whose own timetable has that lesson; null or left out for Week 1. */
  first: { teacher: string; label: string; start: string; end: string; week?: number | null };
  last: { teacher: string; label: string; start: string; end: string; week?: number | null };
}

/** `GET /timetable/my-week`. */
export interface MyWeek {
  /** `off`: a weekday the teacher does not come. */
  days: { day: number; name: string; off: boolean; rows: MyRow[]; hours?: { start: string; end: string } }[];
  /** `hours`: when I come and leave, sent only when my department keeps a teacher timing of its own. */
  today: { date: string; day: number; holiday: string | null; off: boolean; rows: MyRow[]; exams?: MyExamClass[]; duties?: MyDayDuty[]; hours?: { start: string; end: string } };
  /** `published` false: the class's periods are not shown until the school publishes its timetable. */
  classes: { classId: string; sectionId: string | null; label: string; subjects: string[]; periods: number; published: boolean }[];
}

/** Who takes which subject of one class (2026-12-22). */
export interface ChoiceSubject {
  id: string;
  name: string;
  /** The choice it is one of ("Third language"); null for a subject of the class. */
  group: string | null;
}

export interface ChoiceStudent {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  takes: string[];
  chosen: string[];
  notTaking: string[];
  pending: string[];
  /** Subjects with marks of theirs this year. */
  marked: string[];
}

export interface SubjectChoices {
  classId: string;
  sectionId: string | null;
  label: string;
  canWrite: boolean;
  subjects: ChoiceSubject[];
  students: ChoiceStudent[];
}

export interface SaveChoicesInput extends UnitRef {
  students: { studentId: string; takes: string[]; notTaking: string[] }[];
}

/** One row of a teacher's Assign class window (2026-12-26): a class's subject, the days and periods, and the two answers. */
export interface TeacherPeriodsEntry {
  classId: string;
  sectionId: string | null;
  subjectId: string;
  periodsPerWeek?: number;
  slots: { day: number; period: number }[];
  /** The periods the class uses for another subject that go to this one (the tick under the red line), in a week when it says one. */
  replace?: { day: number; period: number; week?: number }[];
  /** The weeks of the month the row is for (every week when left out). */
  weeks?: number[];
  /** The subject is another teacher's in this class and goes to this one (its periods there go with it). */
  takeSubject?: boolean;
  /** Only these periods are the teacher's, every week too: the subject keeps its teacher. */
  keepMain?: boolean;
}

/** Where the teacher's Assign class window starts: a class's subject (Put in timetable), or a box of their timetable (its day and period). */
export interface AssignStart {
  classId?: string;
  sectionId?: string | null;
  subjectId?: string;
  period?: number;
  days?: number[];
}

export interface TeacherPeriodsSaved {
  saved: { label: string; subjectName: string; periods: number; weeks?: number[] }[];
}

/** A one-day change a save wrote (2026-12-26): its id, its date, and the teacher the date had before (null: it was made). */
export interface OneDayWritten {
  id: string;
  date: string;
  before: string | null;
}

/** A teacher's periods of a subject in a class taken out (2026-12-26): `slots`, only those; without it, all of them. */
export interface TeacherPeriodsRemove {
  classId: string;
  sectionId: string | null;
  subjectId: string;
  slots?: { day: number; period: number }[];
}
