/** An exam's time table as the school reads it: the days it has papers, and on each day the papers with their time, subject and classes. */
import { clock12 } from '@/core/utils/dates';
import { dot, plural } from '@/features/pages/format';

export interface ExamPaper {
  id?: string;
  subject: { name: string };
  date: string;
  startTime: string;
  endTime: string;
  classes: { name?: string; label?: string; order?: number }[];
  holiday?: string | null;
  topic?: string | null;
  maxMarks?: number | null;
}

export interface PaperLine {
  key: string;
  subject: string;
  time: string;
  classes: string;
  /** Topic, marks and a holiday warning, in one line. */
  more: string;
}

export interface ExamDay {
  date: string;
  papers: PaperLine[];
}

/** The days of the exam in date order, each with its papers in time order. A subject written at the same time with the same marks and topic by several classes is one line (the school makes a paper for each class). */
export function examDays(papers: ExamPaper[]): ExamDay[] {
  const days = new Map<string, ExamDay>();
  const merged = new Map<string, { paper: ExamPaper; classes: { name: string; order: number }[] }>();
  papers.forEach((p, i) => {
    const key = [p.date.slice(0, 10), p.startTime, p.endTime, p.subject.name, p.maxMarks ?? '', p.topic ?? '', p.holiday ?? ''].join('|');
    const found = merged.get(key) ?? { paper: { ...p, id: p.id ?? String(i) }, classes: [] };
    for (const c of p.classes) {
      found.classes.push({ name: c.name ?? c.label ?? '', order: c.order ?? 0 });
    }
    merged.set(key, found);
  });
  const sorted = [...merged.values()].sort((a, b) =>
    `${a.paper.date} ${a.paper.startTime}`.localeCompare(
      `${b.paper.date} ${b.paper.startTime}`,
    ),
  );
  for (const { paper: p, classes } of sorted) {
    const date = p.date.slice(0, 10);
    const day = days.get(date) ?? { date, papers: [] };
    day.papers.push({
      key: `${p.id}`,
      subject: p.subject.name,
      time: `${clock12(p.startTime)} – ${clock12(p.endTime)}`,
      classes: classes
        .filter(c => c.name)
        .sort((x, y) => x.order - y.order)
        .map(c => c.name)
        .join(', '),
      more: dot(
        p.topic,
        p.maxMarks ? `${p.maxMarks} marks` : '',
        p.holiday ? `holiday: ${p.holiday}` : '',
      ),
    });
    days.set(date, day);
  }
  return [...days.values()];
}

/** "6 papers on 4 days". */
export const examSummary = (days: ExamDay[]): string =>
  days.length === 0
    ? 'Time table not made yet'
    : dot(
        plural(days.reduce((n, d) => n + d.papers.length, 0), 'paper'),
        plural(days.length, 'day'),
      );
