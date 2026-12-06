/**
 * Pages of the website's menu that only show the school's data in the app
 * (a list, some figures, a few lines under each row). One screen draws them
 * all; a page is a `PageDef` that says what to read and how to show it.
 */
import type { Tone } from '@/core/theme/theme';
import type { DiaryFile } from '@/features/classwork/model';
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
  documents?: { base: string; name: string; needs: string[] };
  /** Approve and Decline under the row (a parent's leave the signed-in person may answer). */
  decide?: { id: string };
}

export interface PSection {
  title?: string;
  rows: PRow[];
  /** Said when there are no rows. */
  empty?: string;
}

export interface PView {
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
}
