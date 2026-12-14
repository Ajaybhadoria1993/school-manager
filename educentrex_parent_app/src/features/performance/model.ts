/** How the child is doing subject by subject, from the exam papers and class tests that have marks. */
import type { ChildExams, ChildTests } from '../child/types';

export function bySubject(
  exams: ChildExams | undefined,
  tests: ChildTests | undefined,
): { subject: string; percent: number }[] {
  const all = new Map<string, number[]>();
  const add = (subject: string, percent: number | null | undefined) => {
    if (percent !== null && percent !== undefined) {
      all.set(subject, [...(all.get(subject) ?? []), percent]);
    }
  };
  exams?.items.forEach(e =>
    e.papers.forEach(p => add(p.subject.name, p.result?.percent)),
  );
  tests?.results.forEach(t => add(t.subjectName, t.percent));
  return [...all]
    .map(([subject, values]) => ({
      subject,
      percent: Math.round(
        values.reduce((sum, v) => sum + v, 0) / values.length,
      ),
    }))
    .sort(
      (a, b) => b.percent - a.percent || a.subject.localeCompare(b.subject),
    );
}
