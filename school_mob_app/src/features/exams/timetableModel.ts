/** An exam's time table as the school reads it: the days it has papers, and on each day the papers with their time, subject and classes. */
import { clock12, minutesInIndia, shortDay, todayInIndia } from '@/core/utils/dates';
import type { ChapterFile } from './chaptersModel';
import { dot, plural } from '@/features/pages/format';

export interface ExamPaper {
  id?: string;
  subject: { name: string };
  date: string;
  startTime: string;
  endTime: string;
  classes: { id?: string; name?: string; label?: string; order?: number }[];
  holiday?: string | null;
  topic?: string | null;
  maxMarks?: number | null;
  /** Given as a grade, not in marks. */
  gradeOnly?: boolean;
  /** The lines the admin split the paper into (Written / Oral / Rhymes); `max` null takes a grade only. An older server leaves it out. */
  parts?: {
    name: string;
    max: number | null;
    /** Held on this day, not the paper's. */
    date?: string;
    /** Its own time, when it is not the paper's. */
    startTime?: string;
    endTime?: string;
  }[];
  /** Who enters the marks when the school named a teacher on the paper itself (an oral, a practical; 2026-12-24). Null or left out: the subject's teachers. */
  teacher?: { id: string; name: string } | null;
  /** The chapters accepted for each class (written by the subject teacher, docs/exams.md > Chapters of a paper). */
  chapters?: { classId: string; text: string; files?: ChapterFile[] }[];
}

/**
 * Whether a paper has been held (2026-12-31, the owner: "jo exam ho jaye wo highlight rahe"): its time has ended. One whose day became a holiday
 * was not held.
 */
export function paperOver(
  p: { date: string; endTime: string; holiday?: string | null },
  now = new Date(),
): boolean {
  const day = p.date.slice(0, 10);
  const today = todayInIndia(now);
  const [h, m] = p.endTime.split(':').map(Number);
  return (
    !p.holiday &&
    (day < today || (day === today && h * 60 + m <= minutesInIndia(now)))
  );
}

export interface PaperLine {
  key: string;
  /** It has been held. */
  over: boolean;
  subject: string;
  time: string;
  classes: string;
  /** Marks and a holiday warning, in one line. */
  more: string;
  /** What the paper asks; it can be long, so the screen keeps it off the card (a Topic button opens it). */
  topic: string;
  /** The chapters: "Chapters: Ch 1 to 4" for one class, else a line per class under "Chapters" ("Class 5: Ch 1 to 4"); "" when none. */
  chapters: string;
  /** The accepted photos of the syllabus, shown with the chapters. */
  photos: ChapterFile[];
}

export interface ExamDay {
  date: string;
  papers: PaperLine[];
}

/** The days of the exam in date order, each with its papers in time order. A subject written at the same time with the same marks and topic by several classes is one line (the school makes a paper for each class). */
export function examDays(papers: ExamPaper[]): ExamDay[] {
  const days = new Map<string, ExamDay>();
  const merged = new Map<
    string,
    {
      paper: ExamPaper;
      classes: { name: string; order: number }[];
      chapters: { name: string; order: number; text: string }[];
      photos: ChapterFile[];
    }
  >();
  papers.forEach((p, i) => {
    const key = [
      p.date.slice(0, 10),
      p.startTime,
      p.endTime,
      p.subject.name,
      p.gradeOnly ? 'grade' : p.maxMarks ?? '',
      JSON.stringify(p.parts ?? []),
      p.teacher?.id ?? '',
      p.topic ?? '',
      p.holiday ?? '',
    ].join('|');
    const found = merged.get(key) ?? {
      paper: { ...p, id: p.id ?? String(i) },
      classes: [],
      chapters: [],
      photos: [],
    };
    for (const c of p.classes) {
      found.classes.push({
        name: c.name ?? c.label ?? '',
        order: c.order ?? 0,
      });
      const syllabus = p.chapters?.find(x => x.classId === c.id);
      found.photos.push(...(syllabus?.files ?? []));
      const text = syllabus?.text;
      if (text) {
        found.chapters.push({
          name: c.name ?? c.label ?? '',
          order: c.order ?? 0,
          text,
        });
      }
    }
    merged.set(key, found);
  });
  const sorted = [...merged.values()].sort((a, b) =>
    `${a.paper.date} ${a.paper.startTime}`.localeCompare(
      `${b.paper.date} ${b.paper.startTime}`,
    ),
  );
  for (const { paper: p, classes, chapters, photos } of sorted) {
    const date = p.date.slice(0, 10);
    const day = days.get(date) ?? { date, papers: [] };
    day.papers.push({
      key: `${p.id}`,
      over: paperOver(p),
      subject: p.subject.name,
      time: `${clock12(p.startTime)} – ${clock12(p.endTime)}`,
      classes: classes
        .filter(c => c.name)
        .sort((x, y) => x.order - y.order)
        .map(c => c.name)
        .join(', '),
      topic: p.topic ?? '',
      photos,
      more: dot(
        p.gradeOnly ? 'Grade' : p.maxMarks ? `${p.maxMarks} marks` : '',
        (p.parts ?? [])
          .map(
            x =>
              (x.max === null ? `${x.name} (grade)` : `${x.name} ${x.max}`) +
              apart(x),
          )
          .join(', '),
        p.teacher ? `marks by ${p.teacher.name}` : '',
        p.holiday ? `holiday: ${p.holiday}` : '',
      ),
      chapters:
        chapters.length === 0
          ? ''
          : classes.length === 1
          ? `Syllabus: ${chapters[0].text}`
          : [
              'Syllabus',
              ...chapters
                .sort((x, y) => x.order - y.order)
                .map(c => `${c.name}: ${c.text}`),
            ].join('\n'),
    });
    days.set(date, day);
  }
  return [...days.values()];
}

/** " (20 Jan, 12:00 PM – 1:00 PM)": when a part is held on another day than the paper, or at its own time. */
function apart(x: {
  date?: string;
  startTime?: string;
  endTime?: string;
}): string {
  const when = [
    x.date ? shortDay(x.date) : '',
    x.startTime && x.endTime
      ? `${clock12(x.startTime)} – ${clock12(x.endTime)}`
      : '',
  ].filter(Boolean);
  return when.length > 0 ? ` (${when.join(', ')})` : '';
}

/** "6 papers on 4 days". */
export const examSummary = (days: ExamDay[]): string =>
  days.length === 0
    ? 'Time table not made yet'
    : dot(
        plural(
          days.reduce((n, d) => n + d.papers.length, 0),
          'paper',
        ),
        plural(days.length, 'day'),
      );

const classKey = (c: ExamPaper['classes'][number]) =>
  c.id ?? c.name ?? c.label ?? '';

/** The classes that write a paper of the exam, in the school's order. */
export function examClasses(
  papers: ExamPaper[],
): { id: string; name: string }[] {
  const found = new Map<string, { name: string; order: number }>();
  for (const c of papers.flatMap(p => p.classes)) {
    found.set(classKey(c), {
      name: c.name ?? c.label ?? '',
      order: c.order ?? 0,
    });
  }
  return [...found]
    .sort(([, a], [, b]) => a.order - b.order || a.name.localeCompare(b.name))
    .map(([id, c]) => ({ id, name: c.name }));
}

/** The papers one class writes, each cut down to that class. */
export const papersOfClass = (
  papers: ExamPaper[],
  classId: string,
): ExamPaper[] =>
  papers.flatMap(p => {
    const classes = p.classes.filter(c => classKey(c) === classId);
    return classes.length > 0 ? [{ ...p, classes }] : [];
  });
