/** Exam (the menu's own row since 2026-11-26; it was Test & Exam under Manage school): the school's exams and tests of the year, and what each class writes on which day. */

import type { ReportCard } from "./documents";
import type { MarkLogLine } from "./requests";

export type ExamType = "half_yearly" | "annual" | "quarterly" | "pre_board" | "unit_test" | "monthly_test" | "class_test" | "other";

/** Whether it has come: before its first day, between its first and last day, after its last day. */
export type ExamStatus = "upcoming" | "running" | "over";

/** Whom an exam is for (2026-11-26): the whole school, some departments (their classes), or some classes. */
export type ExamScope = "school" | "departments" | "classes";

/** Whom an exam is for, named, with its classes in the school's order (on the school's list and an exam's page). */
export interface ExamAudience {
  /** "Whole school", "Primary and Middle", "Class 9 and Class 10". */
  label: string;
  departments: { id: string; name: string }[];
  classes: ExamClassRef[];
}

export interface Exam {
  id: string;
  name: string;
  type: ExamType;
  /** "Half-yearly exam", "Monthly test". */
  typeLabel: string;
  /** A full exam takes over the school day (it can have school hours); a test fits into a day that goes on as usual. */
  full: boolean;
  startDate: string;
  endDate: string;
  /**
   * The hours an older exam kept while it was on ("08:00" to "12:30"); null: the school's time on an exam day is the time of the class's papers
   * (2026-11-26: the time is set per paper in the Exam Time Table).
   */
  schoolHours: { start: string; end: string } | null;
  /** Whom it is for; an older server sends none (the whole school). */
  scope?: ExamScope;
  /** Sent on the school's list and an exam's page, not on a class's or a child's reading. */
  audience?: ExamAudience;
  note: string | null;
  status: ExamStatus;
  paperCount: number;
  classCount: number;
  /** False: made inactive. It keeps its papers and marks, and nobody but the school's Exam page reads it (an exam is never deleted). */
  active?: boolean;
  /** How many minutes before a paper the children come (2026-12-03); null (or left out): the school gave none. */
  reportBefore?: number | null;
  /** The per cent of it that goes into the final result of the marksheet (100 when an older server leaves it out); 0: not on the marksheet. */
  counts?: number;
  /** It is over: nothing in it changes any more but `counts`; its marks and report cards go on. */
  closed?: boolean;
  /** Some of its papers are over: it cannot be made inactive. */
  held?: boolean;
}

export interface ExamClassRef {
  id: string;
  name: string;
  /** The school's class order (lowest first). */
  order: number;
}

/** One subject on one day at one time for so many minutes, for one class or several at once. */
export interface ExamPaper {
  id: string;
  examId: string;
  classIds: string[];
  classes: ExamClassRef[];
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  maxMarks: number | null;
  /** Given as a grade (A, B+) and not in marks: out of nothing, in no total. */
  gradeOnly?: boolean;
  /** The lines the paper is split into (Written, Oral, Rhymes: the school's own); none: one box. */
  parts?: PaperPart[];
  topic: string | null;
  /** Who enters this paper's marks when the paper names its own teacher (an oral, a practical); null: the subject's teachers of the class. */
  teacher?: { id: string; name: string } | null;
  /** The chapters of each class of the paper (written by the subject's teacher). */
  chapters?: PaperChapters[];
  /** How many children have a result in this paper, in all its classes. */
  marked: number;
  /** The holiday that is on this paper's day now (declared after the paper was set), or null: the school moves the paper. */
  holiday: string | null;
  /** The time to come by for this paper, or null. */
  reportTime?: string | null;
  /** It is over: nobody changes it or takes it off. */
  closed?: boolean;
}

/** From when to when a class writes: "09:00" to "12:00". */
export interface ExamTimes {
  startTime: string;
  endTime: string;
}

export interface ExamDetail extends Exam {
  /** The one time of all its classes (2027-01-01); null: the school has not set it. */
  timing?: ExamTimes | null;
  /** The classes that have a time of their own. */
  classTimings?: ({ classId: string } & ExamTimes)[];
  papers: ExamPaper[];
  /** The papers taken off (a paper is never deleted: its marks stay), to be brought back. Only the school's Exam page gets them. */
  inactivePapers?: ExamPaper[];
  /** How many children have marks in the exam. */
  markedStudents?: number;
  /** The days of the exam the whole school has off (Sundays aside): no paper is set on them. */
  holidays?: { date: string; name: string }[];
  /** Days only some of its classes have off (their weekly off, a special day of theirs). */
  classHolidays?: { classId: string; date: string; name: string }[];
}

export interface ExamInput {
  name: string;
  type: ExamType;
  startDate: string;
  endDate?: string | null;
  schoolStart?: string | null;
  schoolEnd?: string | null;
  scope?: ExamScope;
  departmentIds?: string[];
  classIds?: string[];
  note?: string | null;
  /** Minutes before a paper to come: 5 to 180, null for none. */
  reportBefore?: number | null;
  /** 0 to 100. */
  counts?: number;
}

/** A class test on a day an exam paper was just put: its teacher is asked to move it. */
export interface TestOnDay {
  label: string;
  subjectName: string;
  date: string;
}

/** One line of a paper: "Written" out of 40, or "Rhymes" with a grade only (`max` null). */
export interface PaperPart {
  name: string;
  max: number | null;
  /** The day it is held on, when that is not the paper's own; null puts it back with the paper. */
  date?: string | null;
  /** Its own time, when it is not the paper's (2027-01-01); both or neither, null puts it back. */
  startTime?: string | null;
  endTime?: string | null;
}

export interface PaperInput {
  subjectId: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  maxMarks?: number | null;
  /** Given as a grade: no marks and no parts are sent with it. */
  gradeOnly?: boolean;
  /** Two lines or more, or none (an empty list takes the lines off a paper); the paper is then out of what they add up to. */
  parts?: PaperPart[];
  topic?: string | null;
  /** The teacher who enters this paper's marks (a paper that is no subject of the class); null takes it off. */
  teacherId?: string | null;
}

// ---- A class's exams for its teachers and the school, a child's for their parent, and the marks (2026-11-06) ------------------------------

/** A paper as a class sees it: the same for every child of the class. */
interface PaperOfClass {
  id: string;
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  topic: string | null;
  maxMarks: number | null;
  /** Given as a grade, not in marks. */
  gradeOnly?: boolean;
  /** The time to come by, or null. */
  reportTime?: string | null;
  /** Its oral or practical that is held apart; left out when there is none. */
  otherDays?: OtherDay[];
}

/** A part of a paper held apart from it: on another day, or at a time of its own. */
export interface OtherDay {
  name: string;
  date: string;
  startTime?: string;
  endTime?: string;
}

export interface ClassPaper extends PaperOfClass {
  /** The chapters of this class (docs/exams.md > Chapters of a paper), or null. */
  chapters?: string | null;
  chapterFiles?: ChapterFile[];
  /** The paper's day has come: marks can be entered. */
  held: boolean;
  /** The caller may enter the marks of this paper in this class (its subject's teacher, the class teacher, the school). */
  canWrite: boolean;
  /** Children of this class (section) with a result in it, and how many it has. */
  marked: number;
  children: number;
  holiday: string | null;
}

export interface ClassExam extends Exam {
  papers: ClassPaper[];
}

/** One day of a class's week on which the class has a paper. */
export interface ExamDay {
  date: string;
  /** Monday is 1, Sunday is 7. */
  day: number;
  /** A full exam is on: that day's lessons are off. A test only goes on top of them. */
  replacesLessons: boolean;
  schoolHours: { start: string; end: string } | null;
  /** The time to come by that day (before its first paper), or null. */
  reportTime?: string | null;
  exams: { id: string; name: string; typeLabel: string; full: boolean }[];
  papers: PaperOfClass[];
}

export interface ExamWeek {
  from: string;
  to: string;
  days: ExamDay[];
}

export interface ClassExams {
  label: string;
  items: ClassExam[];
  week: ExamWeek;
}

export interface MarksSheet {
  paperId: string;
  label: string;
  exam: { id: string; name: string };
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  endTime: string;
  maxMarks: number | null;
  /** The exam timetable says this subject is given as a grade: there is no "out of". */
  gradeOnly?: boolean;
  topic: string | null;
  held: boolean;
  canWrite: boolean;
  marked: number;
  average: number | null;
  /** Held to the rule (docs/requests.md): a child's marks are `locked` 15 minutes after they were entered, then changed only with a request the school admin accepts. */
  limited?: boolean;
  /** The class is published in this exam: what is entered is locked at once, with no 15 minutes. */
  published?: boolean;
  /** What the sheet is out of may still be changed (every mark is inside the caller's own 15 minutes, or the caller is the admin). */
  outOfOpen?: boolean;
  students: { id: string; name: string; admissionNumber: string; rollNumber: number | null; marks: number | null; absent: boolean; locked?: boolean; /** The lines of a locked child still to be filled (the oral comes later). */ open?: string[]; changeableUntil?: string; history?: MarkLogLine[]; grade?: string | null; parts?: MarkPart[]; choose?: boolean }[];
  /** Children of the class who do not take this subject, so are not listed. */
  skipped?: number;
  /** The boxes of each child, from the exam timetable ("Written", "Oral"); none: one box. */
  lines?: MarkLine[];
  /** What the boxes take, as the school admin chose ("grades" also where a line of the paper has no marks). An older server leaves it out: numbers. */
  give?: "marks" | "grades" | "either";
  /** The school's grades, best first. */
  scale?: { name: string; from: number; to: number }[];
}

/** One line of a paper ("Written" out of 80); `max` null takes a grade only. */
export interface MarkLine {
  name: string;
  max: number | null;
  /** Held on this day, not the paper's: filled apart from the others. */
  date?: string;
  /** Its day, while it has not come: it cannot be filled yet. */
  opens?: string;
}

/** What a child has in one of those boxes. */
export interface MarkPart {
  name: string;
  marks: number | null;
  grade: string | null;
  /** Away for this line only ("Oral"): the others are given. */
  absent?: boolean;
}

/** One child as the server takes them: a number (or a grade), or the subject's lines. */
export interface SentMarks {
  studentId: string;
  marks: number | null;
  absent: boolean;
  grade?: string | null;
  parts?: MarkPart[];
}

export interface MarksInput {
  /** What this class's sheet is out of; left out, it stays what it was. */
  maxMarks?: number;
  classId: string;
  sectionId: string | null;
  marks: SentMarks[];
}

export interface ChildPaper extends PaperOfClass {
  chapters?: string | null;
  chapterFiles?: ChapterFile[];
  /** The child's own result in it; null until the marks are entered. */
  result: { marks: number | null; absent: boolean; percent: number | null; grade?: string } | null;
}

export interface ChildExam extends Exam {
  papers: ChildPaper[];
  /** The class teacher published this exam's results for the child's class (2026-12-17): until then there is no result, no total and no report card. */
  published?: boolean;
  /** The marks of the papers with a result (not absent), out of what those papers are out of; null when there is none yet. */
  summary: { marks: number; outOf: number; percent: number; papers: number } | null;
  /** Where the child sits for it (2026-11-27): their roll number and room; null (or left out by an older server) for a child with no class this year. */
  seat?: { rollNumber: number | null; room: string | null } | null;
}

// ---- The children of an exam, their roll numbers and rooms (2026-11-27) --------------------------------------------------------------------

/** A child of a class of the exam, as the Students tab lists them. */
export interface RosterRow {
  id: string;
  name: string;
  admissionNumber: string;
  fatherName: string | null;
  sectionId: string | null;
  sectionName: string | null;
  rollNumber: number | null;
  /** The room whose run holds their roll number, or null. */
  room: string | null;
  classId: string;
  className: string;
}

/** The children of an exam (all its classes), or of one class when it was asked for. */
export interface ExamRoster {
  classId: string | null;
  className: string | null;
  sectionId: string | null;
  sections: { id: string; name: string }[];
  /** The classes read, in the school's order, each with its sections. */
  classes: { id: string; name: string; sections: { id: string; name: string }[] }[];
  items: RosterRow[];
  counts: { students: number; withoutRoll: number; withoutRoom: number };
}

/** A room and the run of roll numbers of a class (or section) that sit in it. */
export interface ExamRoom {
  id: string;
  examId: string;
  room: string;
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  /** What the class or section is called: a class with one section is just "Class 5". */
  place: string;
  fromRoll: number;
  toRoll: number;
  students: number;
}

/** A class or section with children not in a room yet: with a roll number and no room, and with no roll number. */
export interface ExamRoomsLeft {
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  place: string;
  withoutRoom: number;
  withoutRoll: number;
}

/** A teacher who can watch a room, or watches one. */
export interface DutyTeacher {
  id: string;
  name: string;
}

/** The one or two teachers on duty in a room for the whole exam (2026-11-27). */
export interface ExamRoomDuty {
  room: string;
  teachers: DutyTeacher[];
}

/** The roll numbers given in a class or section of the exam: the Rooms tab counts a run with them while it is written. */
export interface ExamRolls {
  classId: string;
  sectionId: string | null;
  numbers: number[];
}

export interface ExamRooms {
  items: ExamRoom[];
  left: ExamRoomsLeft[];
  /** Left out by an older server. */
  duties?: ExamRoomDuty[];
  rolls?: ExamRolls[];
}

/** A room the signed-in teacher watches (their home, 2026-11-27): the exam, who else is there, who sits in it, and the days it has papers. */
/** An oral or a practical the signed-in teacher takes today, one for each class. */
export interface SittingToday {
  paperId: string;
  classId: string;
  sectionId: string | null;
  label: string;
  exam: { id: string; name: string };
  subject: { id: string; name: string };
  part: string;
  startTime: string;
  endTime: string;
}

export interface MyExamDuty {
  exam: { id: string; name: string; startDate: string; endDate: string };
  room: string;
  /** The other teacher on duty there. */
  with: string[];
  seats: { place: string; fromRoll: number; toRoll: number; students: number }[];
  students: number;
  days: { date: string; startTime: string; endTime: string; reportTime?: string | null; papers: { subject: string; classes: string[]; startTime: string; endTime: string }[] }[];
}

// ---- The teacher's Exams page (2026-12-03) ---------------------------------------------------------------------------------------------

/** A room of an exam with who watches it and which roll numbers sit there; `mine`: the reader is on duty in it. */
export interface TeacherExamRoom {
  room: string;
  mine: boolean;
  teachers: DutyTeacher[];
  seats: { place: string; fromRoll: number; toRoll: number; students: number }[];
  students: number;
}

export interface TeacherExamPaper extends PaperOfClass {
  parts?: PaperPart[];
  classIds: string[];
  classes: ExamClassRef[];
  /** The classes of the paper in which the reader teaches its subject: highlighted. */
  myClassIds: string[];
  holiday: string | null;
  chapters?: PaperChapters[];
}

/** The chapters of a paper accepted for one class. */
export interface PaperChapters {
  classId: string;
  text: string;
  files?: ChapterFile[];
}

/** A photo (or PDF) of a syllabus. */
export interface ChapterFile {
  id: string;
  name: string;
  contentType: string;
  size: number;
}

/** One class's chapters of a paper as they stand. */
export interface ChaptersState {
  /** The chapters; null while none were written, "" when only photos were. */
  approved: string | null;
  approvedFiles?: ChapterFile[];
  /** What a request to change them names; null while none were written. */
  id?: string | null;
  /** Until when the reader may still change them on their own (ISO); missing: a change takes the school admin. */
  changeableUntil?: string;
  /** When they were first written and last saved again (null: not since), and who saved them last; missing from an older server. */
  writtenAt?: string | null;
  changedAt?: string | null;
  writtenBy?: string | null;
}

/** One paper of a class where the teacher teaches its subject (My papers). */
export interface MyExamPaper {
  paperId: string;
  classId: string;
  className: string;
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  endTime: string;
  reportTime: string | null;
  holiday: string | null;
  /** The rooms the class sits in, when the school set them. */
  rooms: string[];
  chapters: ChaptersState;
  /** False for a teacher of the subject who is not its main teacher and was not ticked to write them; missing from an older server. */
  canWriteChapters?: boolean;
}

export interface TeacherExam extends Exam {
  /** Every paper of the exam. */
  papers: TeacherExamPaper[];
  /** The classes the teacher holds (class teacher, mother teacher, helper), each with every paper of it. */
  myClasses: { id: string; name: string; papers: TeacherExamPaper[] }[];
  rooms: TeacherExamRoom[];
  /** The teacher's own papers, one line per class. */
  myPapers: MyExamPaper[];
}

export interface TeacherExams {
  items: Exam[];
  /** The one asked for (else the one that is on, else the next); null while the school has none. */
  exam: TeacherExam | null;
}

export interface ExamRoomInput {
  room: string;
  classId: string;
  sectionId: string | null;
  fromRoll: number;
  toRoll: number;
}

export interface ChildExams {
  items: ChildExam[];
  week: ExamWeek;
}

// ---- Result (2026-12-04) ----------------------------------------------------------------------------------------------------------------
/** One marksheet of the signed-in teacher: a paper in a class (section) of a subject they teach. */
export interface TeacherMarksheet {
  paperId: string;
  classId: string;
  sectionId: string | null;
  label: string;
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  topic: string | null;
  held: boolean;
  /** What this class's sheet is out of (the teacher's own, else the paper's). */
  maxMarks: number | null;
  children: number;
  marked: number;
}

export interface TeacherResults {
  exam: { id: string; name: string };
  sheets: TeacherMarksheet[];
  /** How many classes the teacher holds (class teacher, mother teacher): more than 0 gives the My class marksheet. */
  heldClasses: number;
}

/** The marksheets of the classes a teacher holds. */
export interface TeacherClassResults {
  exam: { id: string; name: string };
  classes: (ClassResult & { report: ReportState })[];
}

/** Where a class's report cards stand (2026-12-17): the papers still waiting for children's marks, and whether the class teacher has published them. */
export interface ReportState {
  /** Every child has a result in every paper: the report cards are complete and can be published. */
  ready: boolean;
  waiting: { subject: string; left: number }[];
  /** The class's subjects with no paper in the exam: said before publishing, in case one was forgotten. Left out when there is none. */
  noPaper?: string[];
  /** The class teacher (or the school) may publish; a helper teacher only reads. */
  canPublish: boolean;
  /** May take the class back now: once the parents see a result only the school (or whoever sends results) may. An older server leaves it out. */
  canTakeBack?: boolean;
  published: { at: string; by: string } | null;
  /**
   * Since 2026-12-22 the parents see a published class child by child, as the school sends each one: how many are sent, of how many. null: not published, or
   * published before (every parent sees it).
   */
  sent?: { count: number; of: number } | null;
}

/** One child of a class as the school sends the results home: what their fees say, and whether they are sent. */
export interface ReleaseChild {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  fees: { dueNow: number; due: number; hasAccount: boolean };
  sent: { at: string; by: string; withDues: number } | null;
  /** A teacher changed a mark after the child was sent, so the result was taken back from the parents: to be checked and sent again. */
  marksChanged?: boolean;
}

/** A class's children with their fees and whether each is sent to the parents' app (the school only). */
export interface ReleaseSheet {
  exam: { id: string; name: string };
  label: string;
  ready: boolean;
  waiting: { subject: string; left: number }[];
  /** The class's subjects with no paper in the exam: said before sending, in case one was forgotten. Left out when there is none. */
  noPaper?: string[];
  published: { at: string; by: string } | null;
  /** Published before children were sent one by one: every parent already sees it, until the school takes it back. */
  everyoneSees: boolean;
  children: ReleaseChild[];
}

export interface SendToParentsInput {
  examId: string;
  classId: string;
  sectionId: string | null;
  studentIds: string[];
  /** The school's decision to send a child whose fees are due. */
  allowDues?: boolean;
}

/** Every child's report card of a class for the class teacher's Preview, with where the publishing stands. */
export interface ClassReportCards {
  report: ReportState;
  /** The caller may write the remarks now: a published class is shut for its class teacher, never for the school. */
  canRemark: boolean;
  items: ReportCard[];
}

/** How one class (section) did in an exam. */
export interface ClassSummary {
  classId: string;
  sectionId: string | null;
  label: string;
  students: number;
  subjects: number;
  /** The subjects with a result for every child. */
  done: number;
  average: number | null;
  highest: number | null;
  /** Where the class's report cards stand, for the school's Result page (2026-12-17). */
  report: ReportState;
}

/** One class (section) child by child; `results` are in the papers' order. */
export interface ClassResult {
  classId: string;
  sectionId: string | null;
  label: string;
  papers: { id: string; subject: { id: string; name: string }; date: string; held: boolean; maxMarks: number | null; gradeOnly?: boolean; marked: number; takers?: number }[];
  students: {
    id: string;
    name: string;
    admissionNumber: string;
    rollNumber: number | null;
    results: ({ marks: number | null; absent: boolean; outOf: number | null; grade?: string; /** Away for these lines only ("Oral"). */ absentIn?: string[]; /** Lines given as a grade beside others in marks ("Oral A"). */ gradesIn?: string[] } | null)[];
    total: number | null;
    outOf: number;
    percent: number | null;
    /** The papers (by id) of subjects this child does not take. */
    notTaking?: string[];
  }[];
}

/** The students a name search of the Result found, under their own class. */
export interface ResultSearch {
  classes: ClassResult[];
  /** There were more than the answer holds. */
  more: boolean;
}
