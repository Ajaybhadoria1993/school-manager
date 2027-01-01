/** What `/parent/...` answers (mirrors the backend's ParentService and the services behind it). */

import type { OtherDay } from '@/features/exams/lines';

export interface ChildSummary {
  id: string;
  name: string;
  admissionNumber: string;
  gender: string | null;
  dateOfBirth: string | null;
  place: {
    className: string;
    sectionName: string | null;
    rollNumber: number | null;
    /** "Class 5 - A". */
    label: string;
  } | null;
}

export interface MyChildren {
  parent: { name: string; school: string };
  items: ChildSummary[];
}

export interface ChildDetail extends ChildSummary {
  admissionDate: string;
  bloodGroup: string | null;
  category: string | null;
  classTeacher: { name: string } | null;
  address: {
    line1?: string | null;
    line2?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
  } | null;
  guardians: {
    name: string;
    relation: string;
    isPrimary: boolean;
    mobile: string | null;
    /** The parent's photo the school saved (`data:image/...`), or null (2026-12-27). */
    photo?: string | null;
  }[];
  /** The child's photo the school saved (`data:image/...`), or null. */
  photo?: string | null;
}

/** One side of a paper as it was given (2026-12-27). */
export interface ChildDocumentFile {
  name: string;
  size: number;
  contentType: string;
  uploadedAt: string;
  /** The school's staff, or the parent from this app. */
  uploadedBy?: 'school' | 'parent';
  /** I gave it less than 15 minutes ago: until when I may still change or remove it (2026-12-30). */
  changeableUntil?: string;
}

/** A paper the school asks of the child: its front, and its optional back side. */
export interface ChildDocument {
  key: string;
  label: string;
  file: ChildDocumentFile | null;
  back: ChildDocumentFile | null;
}

export type DocumentSide = 'front' | 'back';

/** A picture or a PDF from the phone, as React Native sends a file: { uri, name, type }. */
export interface PickedFile {
  uri: string;
  name: string;
  type: string;
}

export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'late'
  | 'half_day'
  | 'leave';
export type AttendanceTally = Record<AttendanceStatus, number> & {
  days: number;
  percent: number | null;
};
export interface ChildAttendance {
  month: string;
  days: {
    date: string;
    status: AttendanceStatus;
    reason?: string | null;
    /** A half day: how many periods the child was there. */
    periods?: number | null;
  }[];
  monthTally: AttendanceTally;
  year: AttendanceTally;
}

export interface DiaryFile {
  id: string;
  name?: string;
  contentType: string;
}
export interface ChildDiary {
  date: string;
  entries: {
    subjectName: string;
    chapter: { number: number; name: string; done: boolean } | null;
    taught: string;
    homework: string;
    writtenBy: string;
    files?: DiaryFile[];
  }[];
}

export interface ChildTimetable {
  label: string;
  days: {
    day: number;
    name: string;
    slots: {
      kind: string;
      label: string;
      start: string;
      end: string;
      period: number | null;
    }[];
  }[];
  cells: {
    day: number;
    period: number;
    lessons: {
      subjectId: string;
      teacherId: string | null;
      room: string | null;
    }[];
  }[];
  allotments: {
    subjectId: string;
    subjectName: string;
    teacherId: string | null;
  }[];
  teachers: { id: string; name: string }[];
}

export interface SpecialDay {
  id: string;
  date: string;
  endDate: string;
  title: string;
  slots: unknown[];
  activity?: { name: string; start: string; end: string } | null;
  note?: string | null;
}

export interface TestRow {
  id: string;
  subjectName: string;
  date: string;
  topic: string;
  maxMarks: number;
}
export interface ChildTests {
  upcoming: (TestRow & { holiday?: string | null })[];
  results: (TestRow & {
    marks: number | null;
    absent: boolean;
    percent: number | null;
  })[];
  average: number | null;
}

export interface ExamPaper {
  id: string;
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  endTime: string;
  reportTime: string | null;
  topic: string | null;
  chapters: string | null;
  maxMarks: number | null;
  /** Its oral or practical that is held apart; an older server leaves it out. */
  otherDays?: OtherDay[];
  result: {
    marks: number | null;
    absent: boolean;
    percent: number | null;
    /** The grade the teacher gave instead of marks: shown in place of the number. */
    grade?: string;
    /** The lines the paper was split into, as the teacher gave them (2026-12-23); left out for a paper with one box. */
    parts?: { name: string; max: number | null; marks: number | null; grade: string | null; absent?: boolean }[];
  } | null;
}
export interface ChildExam {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  papers: ExamPaper[];
  /** The class teacher has published the class: only then do the papers carry the child's result and the exam a total (2026-12-17). */
  published?: boolean;
  summary: {
    marks: number;
    outOf: number;
    percent: number;
    papers: number;
  } | null;
  seat: { rollNumber: number | null; room: string | null } | null;
}
export interface ChildExams {
  items: ChildExam[];
}

export interface ChildBus {
  assigned: boolean;
  route?: {
    name: string;
    from?: string | null;
    to?: string | null;
    morningStart: string | null;
    afternoonStart: string | null;
    /** Every stop in order with its times. */
    stops?: {
      name: string;
      pickupTime: string | null;
      dropTime: string | null;
    }[];
  };
  stop?: {
    name: string;
    pickupTime: string | null;
    dropTime: string | null;
  } | null;
  vehicle?: { number: string; registrationNumber: string } | null;
  driver?: { name: string; mobile: string } | null;
  attendant?: { name: string; mobile: string } | null;
  tracking?: {
    enabled: boolean;
    live: {
      lat: number;
      lng: number;
      speedKmph: number | null;
      ageSeconds: number;
    } | null;
    lastSeenSeconds: number | null;
    /** Why the live bus is standing (the driver paused the trip). */
    paused?: { reason: string } | null;
  };
}

/** "moved": not paid in its session, moved into the next one (2026-12-27). */
export type FeeLineStatus = 'paid' | 'upcoming' | 'due' | 'late' | 'moved';
export interface FeeAccount {
  year: { id: string; name: string; endDate?: string };
  years: { id: string; name: string; due: number }[];
  lines: {
    id: string;
    name: string;
    dueDate: string;
    kind?: string;
    net: number;
    paid: number;
    /** What of it was moved into the next session. */
    moved?: number;
    due: number;
    status: FeeLineStatus;
  }[];
  totals: {
    total: number;
    discount: number;
    paid: number;
    due: number;
    dueNow: number;
  };
  payments: {
    id: string;
    number: string;
    paidOn: string;
    mode: string;
    reference: string | null;
    amount: number;
    status: string;
    receivedBy: string;
    /** `left`: what is still owed on that fee right after this receipt. */
    lines: { name: string; amount: number; left?: number }[];
    /** The year right after this receipt (a later payment never changes it). */
    after?: {
      paid: number;
      due: number;
      advance: number;
      now: number;
      next: { date: string; amount: number; names: string[] } | null;
    };
  }[];
}

export type LeaveStatus = 'pending' | 'approved' | 'declined' | 'cancelled';
export interface Leave {
  id: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  note: string | null;
}

export interface SchoolHeader {
  name: string;
  address: string | null;
  phone: string | null;
}
export interface IdCard {
  school: SchoolHeader;
  year: { name: string; endDate: string };
  student: {
    name: string;
    admissionNumber: string;
    rollNumber: number | null;
    classLabel: string | null;
    dateOfBirth: string | null;
    bloodGroup: string | null;
    address: string | null;
    photo: string | null;
  };
  guardian: { name: string; relation: string; mobile: string | null } | null;
}
export interface AdmitCard {
  school: SchoolHeader;
  year: { name: string };
  exam: { name: string };
  student: {
    name: string;
    admissionNumber: string;
    rollNumber: number | null;
    classLabel: string | null;
    fatherName: string | null;
  };
  papers: {
    date: string;
    day: string;
    subject: string;
    start: string;
    end: string;
    maxMarks: number | null;
    gradeOnly?: boolean;
    otherDays?: OtherDay[];
  }[];
  instructions: string[];
}
export interface ReportCard {
  school: SchoolHeader;
  year: { name: string };
  exam: { name: string };
  student: {
    name: string;
    admissionNumber: string;
    rollNumber: number | null;
    className: string | null;
    sectionName: string | null;
    sectionCount: number;
  };
  subjects: {
    subject: string;
    marks: number | null;
    outOf: number;
    absent: boolean;
    grade: string | null;
    passed: boolean | null;
    /** The grade the teacher gave instead of marks. */
    given?: string;
    /** The lines of the paper the child was away for ("Oral"), the others being given. */
    absentIn?: string[];
    /** Lines given as a grade beside others in marks ("Oral A"). */
    gradesIn?: string[];
  }[];
  totals: {
    marks: number;
    outOf: number;
    percent: number;
    grade: string;
    result: 'pass' | 'fail' | 'awaited';
  } | null;
  attendance: { present: number; days: number; percent: number | null };
  classTeacher: string | null;
  rank: { position: number; of: number } | null;
  remark: string | null;
  principalName: string | null;
}

export type CalendarKind = 'holiday' | 'event' | 'special';
export interface CalendarEvent {
  id: string;
  title: string;
  kind: CalendarKind;
  startDate: string;
  endDate: string;
  note: string | null;
}

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  childId: string | null;
  readAt: string | null;
  createdAt: string;
}
export interface NotificationPage {
  items: NotificationItem[];
  unread: number;
  hasMore: boolean;
}
