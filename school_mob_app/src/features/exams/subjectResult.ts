/** A class's marks in an exam as its class teacher reads them (2026-12-31): a subject child by child, or a child subject by subject. */
import type { ClassResult } from '@/features/pages/defs/exams';
import { absentInText } from './model';

export type MarkState = 'given' | 'left' | 'absent';

export interface SubjectChild {
  id: string;
  name: string;
  rollNumber: number | null;
  state: MarkState;
  /** "18 / 20", a grade, "Absent" or "Not given"; "60 / 100 · Oral absent" for one away for a part only. */
  words: string;
}

type Given = ClassResult['students'][number]['results'][number];

const stateOf = (r: Given): MarkState =>
  !r ? 'left' : r.absent ? 'absent' : 'given';

const wordsOf = (r: Given): string =>
  !r
    ? 'Not given'
    : r.absent
    ? 'Absent'
    : [
        r.grade ?? `${r.marks ?? '–'} / ${r.outOf ?? '–'}`,
        ...(r.gradesIn ?? []),
        absentInText(r.absentIn),
      ]
        .filter(Boolean)
        .join(' · ');

export interface ChildSubject {
  id: string;
  name: string;
  date: string;
  teachers: string;
  state: MarkState;
  /** As a child's words; "Upcoming" while the exam is still to come. */
  words: string;
}

/** The subjects a child takes, in the order of the exam. */
export function childSubjects(
  c: ClassResult,
  studentId: string,
): ChildSubject[] {
  const child = c.students.find(s => s.id === studentId);
  return c.papers.flatMap((p, i) => {
    if (!child || child.notTaking?.includes(p.id)) {
      return [];
    }
    const r = child.results[i];
    return [
      {
        id: p.id,
        name: p.subject.name,
        date: p.date,
        teachers: teachersOf(p),
        state: stateOf(r),
        words: !r && !p.held ? 'Upcoming' : wordsOf(r),
      },
    ];
  });
}

/** Who teaches the subject in this class; nothing from an older server, which does not say. */
export const teachersOf = (p: ClassResult['papers'][number]): string =>
  p.teachers ? p.teachers.join(', ') || 'No teacher yet' : '';

/** The children who take the subject, in the list's order (A to Z), each with their marks, Absent, or nothing given yet. */
export function subjectChildren(
  c: ClassResult,
  paperId: string,
): SubjectChild[] {
  const at = c.papers.findIndex(p => p.id === paperId);
  return c.students
    .filter(st => at >= 0 && !st.notTaking?.includes(paperId))
    .map(({ id, name, rollNumber, results }) => ({
      id,
      name,
      rollNumber,
      state: stateOf(results[at]),
      words: wordsOf(results[at]),
    }));
}

/** Whether what is typed finds this child: a part of the name, or the roll number. Nothing typed finds everyone. */
export const isFound = (
  child: { name: string; rollNumber: number | null },
  typed: string,
): boolean => {
  const word = typed.trim().toLowerCase();
  return (
    !word ||
    child.name.toLowerCase().includes(word) ||
    String(child.rollNumber ?? '') === word
  );
};

/** By name or roll number, and only the ones of the card that is pressed. */
export const findChildren = (
  children: readonly SubjectChild[],
  typed: string,
  state: MarkState | null,
): SubjectChild[] =>
  children.filter(c => (!state || c.state === state) && isFound(c, typed));
