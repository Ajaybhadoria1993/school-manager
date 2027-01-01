/**
 * Pages of the website's menu that only show the school's data in the app
 * (a list, some figures, a few lines under each row). One screen draws them
 * all; a page is a `PageDef` that says what to read and how to show it.
 */
import type { ChaptersRef } from '@/features/exams/ui/PaperCard';
import type { TimingCardData } from '@/features/timetable/timingModel';
import type { Tone } from '@/core/theme/theme';
import type { Bar } from '@/shared/ui/BarChart';
import type { StatItem } from '@/shared/ui/kit';
import type { IconName } from '@/shared/ui/Icon';
import type { AskSpec } from '@/shared/ui/AskWindow';
import type { PageRoute } from '@/navigation/routes';
import type { DiaryFile, DiaryPart } from '@/features/classwork/model';
import type { PaperRef } from '@/features/accounts/api';
import type { SheetRef } from '@/features/exams/model';
import type { PeriodKind } from '@/core/utils/dateRange';
import type { PersonMarks } from '@/features/attendance/personMarks';
import type { RemindRef } from './remindTeacher';

/** One subject's class work and homework, read in full on its own screen (features/pages/ui/DiaryReadScreen). */
export interface DiaryReading {
  title: string;
  /** Teacher and time. */
  sub: string;
  /** The chapter taught, when one was named. */
  chapter?: string;
  taught: string;
  homework: string;
  files: DiaryFile[];
  /** When each was given ("30 Dec, 9:04 pm"); `late`: on a day after the one it is of; `by`: the subject's other teacher, who gave it. */
  given?: Partial<Record<DiaryPart, { at: string; late: boolean; by?: string }>>;
  /** Its teacher has something not given that day: a Remind button under it, for whoever may remind (Teacher Daily Report). */
  remind?: RemindRef;
}

/** A button in an opened row (Cancel expense, Set salary, Add follow-up): a window that asks what is needed and saves it. */
export interface RowAction {
  label: string;
  /** Does one thing at once and says what happened ('' says nothing: the person changed their mind). */
  run?: () => Promise<string>;
  icon?: IconName;
  /** The school permissions that show it (the server checks again). */
  needs: string[];
  /** A teacher's own work (publishing the report cards of the class they are the class teacher of): shown with no school permission; the server checks the class. */
  own?: boolean;
  /** The school admin and the principal only read this (inquiries). */
  notHeads?: boolean;
  /** The super admin's switches that grey this button. */
  features?: string[];
  /** The window's boxes; read first when they need something from the server (a person's salary). */
  ask?: () => AskSpec | Promise<AskSpec>;
  /** Opens a screen of its own instead (an inquiry's Change, the arrangements of a teacher's leave). */
  go?: PageRoute;
}

/** A bar chart of a page or of an opened row. */
export interface PChart {
  title: string;
  bars: Bar[];
}

export type PLines = [label: string, value: string][];

export interface PRow {
  id: string;
  title: string;
  /** The class it is of (a class test's), highlighted under the title. */
  of?: string;
  /** The day it is about (a paper's), highlighted under the title. */
  day?: string;
  sub?: string | null;
  /** A small coloured word on the right ("Active", "Late"). */
  tag?: string;
  tone?: Tone;
  /** Initials in a circle on the left. */
  lead?: string;
  /** The person's photo (`data:image/...`): shown in place of the initials, and it opens large when tapped (2026-12-27). */
  photo?: string | null;
  /** `photo` is an address of the API, read with the sign-in's token (a pickup's photo). */
  photoAuthed?: boolean;
  /** Whose photo it is, when not the row's title (the person who collected a child). */
  photoName?: string;
  /** A large photo at the top of the opened row (who collected a child): it opens full size when tapped. */
  picture?: { photo: string; authed?: boolean; name: string };
  /** A child waiting at the gate: tapping the row opens Pickup for them, for whoever may hand a child over (2026-12-28, the owner). */
  pickupOf?: string;
  /** Lines shown when the row is opened. */
  details?: [label: string, value: string][];
  /** Opens a class test: its marks to enter or read (Class tests). */
  classTest?: { id: string; title: string };
  /** What this row is under each of the page's filters (`PView.filters`). */
  only?: Record<string, string>;
  /** Opens the marks of a paper for a class (a teacher’s Result) instead of the lines. */
  marks?: { sheet: SheetRef; title: string };
  /** Opens every child's report card of a class the class teacher holds, to look at before publishing (a teacher's Result > My class). */
  reportCards?: {
    examId: string;
    classId: string;
    sectionId: string | null;
    label: string;
  };
  /** A Send to parent app button under the row (the school admin and the principal only): sends the class's results child by child. */
  sendToParents?: {
    examId: string;
    classId: string;
    sectionId: string | null;
    label: string;
  };
  /** Opens a class's marksheets on the school's template. */
  marksheet?: { classId: string; sectionId: string | null; label: string };
  /** Opens one subject of the class teacher's class: each child's marks, only to read. */
  subjectResult?: {
    examId: string;
    classId: string;
    sectionId: string | null;
    paperId: string;
    title: string;
    label: string;
  };
  /** Opens one child of the class teacher's class: their marks in every subject, and the marksheet. */
  studentResult?: {
    examId: string;
    classId: string;
    sectionId: string | null;
    studentId: string;
    title: string;
    label: string;
  };
  /** Lines read only when the row is opened (an exam's time table), so the list costs one request. */
  lazy?: {
    key: string;
    load: () => Promise<PLines | { lines: PLines; charts: PChart[] }>;
  };
  /** A bar under the row's words: its share (0 to 1) of the longest. */
  bar?: number;
  /** Opens one of my letters in full. */
  letter?: { id: string };
  /** Opens a class's week of periods on its own screen (Class timetables). */
  timetable?: { classId: string; sectionId: string | null; label: string };
  /** Opens an exam's time table on its own screen (Exam). */
  exam?: { id: string; title: string; sub?: string; teacher?: boolean };
  /** Opens the class work and homework of a subject on their own screen. */
  diary?: DiaryReading;
  /** A Documents button in the opened row, for whoever holds one of these school permissions. */
  documents?: { base: string; name: string; needs: string[]; files?: string };
  /** An Attendance button in the opened row (a teacher or staff member's session), for whoever holds one of these school permissions. */
  attendance?: {
    kind: 'teacher' | 'staff';
    id: string;
    name: string;
    needs: string[];
  };
  /** Make a joining or experience letter for this person (whoever may make letters). */
  makeLetter?: {
    type: 'teacher' | 'staff';
    personId: string;
    kinds: ('joining' | 'experience')[];
  };
  /** Download / WhatsApp / Send to app in the opened row: a receipt, a salary slip, a voucher. */
  paper?: PaperRef;
  /** A Collect fee button in the opened row (whoever may take fees), and the student's earlier receipts to send again. */
  collect?: {
    studentId: string;
    name: string;
    dueNow: number;
    mobile: string | null;
  };
  /** A Pay button in the opened row of an unpaid salary slip (whoever may pay salary). */
  pay?: { slipId: string; name: string; net: number };
  /** Buttons that change this record, in the opened row. */
  actions?: RowAction[];
  /** Buttons shown under the row without opening it (Pay salary, Undo salary). */
  under?: RowAction[];
  /** Rings this number (a Call button in the opened row). */
  call?: string;
  /** The student the row is about: their RTE / BPL tag beside the title. */
  studentId?: string;
  /** Opens the student's whole fee page (Student fees). */
  fees?: { studentId: string; name: string };
  /** Opens one class's fees, where they are changed (Fee structure). */
  classFees?: { id: string; name: string };
  /** Opens Add student with what the family said already in it (Inquiries > Admit): one Admit for each child still to be admitted. */
  admit?: { inquiryId: string; children?: { id: string; name: string }[] };
  /** P · A · L · H · Lv under a teacher's or a staff member's name on one day (Teacher / Staff attendance, whoever has attendance.markPeople). */
  personMarks?: PersonMarks;
  /** Approve and Decline under the row (a leave the signed-in person may answer): each asks in a window first. */
  decide?: (answer: 'approved' | 'declined') => AskSpec;
  /** Write or change the chapters of one of the teacher's exam papers, in the opened row (My exams > My papers). */
  chapters?: ChaptersRef;
  /** A timing with who follows it, drawn as its own card (School timings). */
  timing?: TimingCardData;
}

export interface PSection {
  title?: string;
  rows: PRow[];
  /** Said when there are no rows. */
  empty?: string;
}

/** A line of chips that narrows what is already read: all of it, or the rows of one choice. */
export interface PFilter {
  key: string;
  /** The first chip ("All classes"); left out: one choice is always on, the first until another is pressed. */
  all?: string;
  /** Drawn as cards with how many rows each has; none is on until pressed. */
  cards?: boolean;
  choices: PChoice[];
}

export interface PView {
  filters?: PFilter[];
  /** Said when the filters leave no row. */
  none?: string;
  stats?: StatItem[];
  /** Bar charts under the figures. */
  charts?: PChart[];
  /** A line of plain words above the lists. */
  note?: string;
  /** What the line is about is over: it is green with a tick. */
  noteDone?: boolean;
  sections: PSection[];
  /** The list has more to read (only the first section grows). */
  hasMore?: boolean;
}

export interface PChoice {
  id: string;
  name: string;
  /** It is over (an exam): its chip has a green tick. */
  done?: boolean;
  /** The colour of its card (`PFilter.cards`). */
  tone?: Tone;
}

export interface PCtx {
  /** The open tab, when the page has tabs. */
  tab: string;
  /** The day, when the page has a day. */
  date: string;
  /** The first and last day, when the page has the date filter (`range`); never after today with `noFuture`. */
  from: string;
  to: string;
  /** The open choice (an exam), when the page has them. */
  choice: string | null;
  page: number;
  /** What is chosen in each of the page's server filters (`picks`); null: all. */
  picked: Record<string, string | null>;
  /** The words typed in the search box, once the typing has stopped (only for a page with `serverSearch`). */
  search?: string;
}

/** A button at the top of a page, beside its title (Add teacher, Add expense, Make slips): it opens a screen, or does one thing and says what happened. */
export interface PageAction {
  label: string;
  icon: IconName;
  /** The school permissions that show it (the server checks again). */
  needs: string[];
  /** A teacher's own work (a class test of their subject): every teacher login sees it, with no school permission; the server checks their subject. */
  teacherOwn?: boolean;
  /** The school admin and the principal only read this (inquiries): the button is for the people who write them. */
  notHeads?: boolean;
  /** Everyone who sees the page (their own photo on Settings): no school permission. */
  anyone?: boolean;
  route?:
    | 'AddExpense'
    | 'AdmitStudent'
    | 'AddTeacher'
    | 'AddStaff'
    | 'AddInquiry'
    | 'AddClassTest'
    | 'Pickup';
  /** What the screen is opened with (Add inquiry: which kind of person). */
  params?: Record<string, string>;
  run?: () => Promise<string>;
  /** A short `run` that sits beside the title (PDF); the others stay above the list, where their words fit. */
  beside?: boolean;
  /** Opens a window that asks and saves (Add vendor, Late fine). */
  ask?: () => AskSpec | Promise<AskSpec>;
}

/** A line of chips the server narrows the list by (the head of an expense, the class of a student). */
export interface PPick {
  key: string;
  /** The first chip ("All heads"). */
  all: string;
  load: () => Promise<PChoice[]>;
}

export interface PageDef {
  title: string;
  sub?: string;
  /** What the website's area is called, so the page reads again when it changes. */
  area: string;
  tabs?: { key: string; label: string }[];
  /** A day with arrows; `future` lets days to come be chosen. */
  day?: {
    future?: boolean;
    /** Only on some of the tabs (Student pickup: the register has a day, today's students do not). */
    on?: (tab: string) => boolean;
  };
  /** The date filter (a day, a week, a month, a year, any days): what it starts on, and whether days to come have anything to show. */
  range?: {
    /** "all": every day until one is chosen (`from` and `to` are then empty). */
    start: Exclude<PeriodKind, 'custom'> | 'all';
    noFuture?: boolean;
    /** Only on some of the tabs (Expenses has it, Vendors does not). */
    on?: (tab: string) => boolean;
  };
  picks?: (tab: string) => PPick[];
  /** Numbers on the tabs and the chips, by the tab ("teachers", also on its first chip) and by its choice ("teachers.late"). */
  counts?: {
    key: readonly string[];
    load: () => Promise<Record<string, number>>;
  };
  /** The choices (exams), read first; the newest comes first. */
  choices?: () => Promise<PChoice[]>;
  choiceName?: string;
  /** A box that filters what is read, by words in a row. */
  search?: string;
  /** Only on some of the tabs. */
  searchOn?: (tab: string) => boolean;
  /** The server finds the rows for the words typed (the whole list, not only the pages read), and the box does not filter them again. */
  serverSearch?: boolean;
  load: (ctx: PCtx) => Promise<PView>;
  /** The buttons of the open tab: the first beside the title, the rest above the list. */
  action?: (ctx: PCtx) => PageAction | PageAction[] | null;
}
