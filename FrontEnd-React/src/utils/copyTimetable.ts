import type { ExamPaper } from "../types";

/** What the class the timetable is copied to allows. */
interface Into {
  /** The subjects the class studies; empty while it has no list yet: every subject fits. */
  studied: ReadonlySet<string>;
  /** The subjects it already has in this exam. */
  have: ReadonlySet<string>;
  /** The days that cannot take a paper: one is there, no school, or passed. */
  shut: (date: string) => boolean;
  /** How many more papers it can have. */
  room: number;
}

/**
 * Another class's exam timetable as new rows (2027-01-01, the owner: "ek class ka exam timetable dusri class mein copy karne ka button"). A subject the class already has is
 * left as it is, one it does not study is left out and named; a day that cannot be used comes empty, for the school to choose. A paper of its own teacher (a practical that is
 * no class's subject) comes too. The syllabus does not: it is another class's.
 */
export function copyOf(papers: readonly ExamPaper[], into: Into): { rows: { paper: ExamPaper; date: string }[]; notStudied: string[]; noRoom: string[] } {
  const fresh = [...papers].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)).filter((p) => !into.have.has(p.subject.id));
  const fits = (p: ExamPaper) => into.studied.size === 0 || into.studied.has(p.subject.id) || !!p.teacher;
  const good = fresh.filter(fits);
  const used = new Set<string>();
  const rows = good.slice(0, Math.max(0, into.room)).map((paper) => {
    const date = into.shut(paper.date) || used.has(paper.date) ? "" : paper.date;
    used.add(paper.date);
    return { paper, date };
  });
  return { rows, notStudied: fresh.filter((p) => !fits(p)).map((p) => p.subject.name), noRoom: good.slice(Math.max(0, into.room)).map((p) => p.subject.name) };
}
