/**
 * Pages of the website's menu that only show the school's data in the app
 * (a list, some figures, a few lines under each row). One screen draws them
 * all; a page is a `PageDef` that says what to read and how to show it.
 */
import type { ChaptersRef } from '@/features/exams/ui/PaperCard';
import type { Tone } from '@/core/theme/theme';
import type { IconName } from '@/shared/ui/Icon';
import type { DiaryFile } from '@/features/classwork/model';
import type { PaperRef } from '@/features/accounts/api';
import type { SheetRef } from '@/features/exams/model';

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
}

export interface PRow {
  id: string;
  title: string;
  sub?: string | null;
  /** A small coloured word on the right ("Active", "Late"). */
  tag?: string;
  tone?: Tone;
  /** Initials in a circle on the left. */
  lead?: string;
  /** Lines shown when the row is opened. */
  details?: [label: string, value: string][];
  /** Opens a class test: its marks to enter or read (Class tests). */
  classTest?: { id: string; title: string };
  /** What this row is under each of the page's filters (`PView.filters`). */
  only?: Record<string, string>;
  /** Opens the marks of a paper for a class (a teacher’s Result) instead of the lines. */
  marks?: { sheet: SheetRef; title: string };
  /** Lines read only when the row is opened (an exam's time table), so the list costs one request. */
  lazy?: { key: string; load: () => Promise<[label: string, value: string][]> };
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
  /** Make a joining or experience letter for this person (whoever may make letters). */
  makeLetter?: {
    type: 'teacher' | 'staff';
    personId: string;
    kinds: ('joining' | 'experience')[];
  };
  /** Open PDF / WhatsApp / Send to app in the opened row: a receipt, a salary slip, a voucher. */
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
  /** Approve and Decline under the row (a parent's leave the signed-in person may answer). */
  decide?: { id: string };
  /** Write or change the chapters of one of the teacher's exam papers, in the opened row (My exams > My papers). */
  chapters?: ChaptersRef;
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
  /** The first chip ("All classes"). */
  all: string;
  choices: PChoice[];
}

export interface PView {
  filters?: PFilter[];
  /** Said when the filters leave no row. */
  none?: string;
  stats?: { value: string | number; label: string; tone?: Tone }[];
  /** A line of plain words above the lists. */
  note?: string;
  sections: PSection[];
  /** The list has more to read (only the first section grows). */
  hasMore?: boolean;
}

export interface PChoice {
  id: string;
  name: string;
}

export interface PCtx {
  /** The open tab, when the page has tabs. */
  tab: string;
  /** The day, when the page has a day. */
  date: string;
  /** The open choice (an exam), when the page has them. */
  choice: string | null;
  page: number;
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
  route?:
    | 'AddExpense'
    | 'AdmitStudent'
    | 'AddTeacher'
    | 'AddStaff'
    | 'AddInquiry'
    | 'AddClassTest';
  /** What the screen is opened with (Add inquiry: which kind of person). */
  params?: Record<string, string>;
  run?: () => Promise<string>;
}

export interface PageDef {
  title: string;
  sub?: string;
  /** What the website's area is called, so the page reads again when it changes. */
  area: string;
  tabs?: { key: string; label: string }[];
  /** A day with arrows; `future` lets days to come be chosen. */
  day?: { future?: boolean };
  /** The choices (exams), read first; the newest comes first. */
  choices?: () => Promise<PChoice[]>;
  choiceName?: string;
  /** A box that filters what is read, by words in a row. */
  search?: string;
  load: (ctx: PCtx) => Promise<PView>;
  /** A button above the list, for what the open tab can do. */
  action?: (ctx: PCtx) => PageAction | null;
}
