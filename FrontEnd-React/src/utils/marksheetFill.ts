/**
 * "Fill from exam timetable" on the marksheet template page: the columns and subjects of the chosen exams are added to the template being typed,
 * each box with what the paper is out of. It only adds and fills what is empty: nothing the school wrote is changed or taken away, and nothing is
 * saved until the school presses Save.
 */
import { MARKSHEET_LIMITS } from "../constants/marksheet";
import type { PaperPart, TimetableExam } from "../types";
import type { TemplateDraft } from "./marksheet";

const HEADING = 30; // the longest heading of a column (the server says the same)
const NO_MAX = 100;

/** The server's way of comparing names: any capitals, any spaces. */
const keyOf = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const isGrade = (cell: string) => /^g(rade)?$/i.test(cell.trim());
const isEmpty = (cell: string) => cell.trim() === "" || cell.trim() === "-";

/** The column that takes this exam: the one that says so, else one with no exam chosen whose heading is its name (the server's rule). */
export function columnOfExam(columns: TemplateDraft["columns"], examName: string): number {
  const key = keyOf(examName);
  const chosen = columns.findIndex((c) => !!c.exam && keyOf(c.exam) === key);
  return chosen >= 0 ? chosen : columns.findIndex((c) => !c.exam && keyOf(c.label) === key);
}

/** One subject's paper in one exam, over the template's classes. */
interface Paper {
  subject: string;
  /** The highest the classes' papers are out of; null: none of them says. */
  max: number | null;
  differs: boolean;
  /** The lines the paper was split into in the timetable (two or more; none: one box). Of the first class that has them. */
  parts: PaperPart[];
}

const partsKey = (parts: readonly PaperPart[]) => parts.map((p) => `${keyOf(p.name)}:${p.max ?? "G"}`).join("|");

function papersOf(exam: TimetableExam, classIds: readonly string[]): Paper[] {
  const bySubject = new Map<string, { subject: string; maxes: (number | null)[]; splits: PaperPart[][] }>();
  for (const p of exam.papers) {
    if (!classIds.includes(p.classId)) continue;
    const entry = bySubject.get(keyOf(p.subject)) ?? { subject: p.subject, maxes: [], splits: [] };
    entry.maxes.push(p.maxMarks);
    entry.splits.push(p.parts ?? []);
    bySubject.set(keyOf(p.subject), entry);
  }
  return [...bySubject.values()].map(({ subject, maxes, splits }) => {
    const said = maxes.filter((m): m is number => m !== null);
    const split = splits.find((s) => s.length >= 2) ?? [];
    return { subject, max: said.length ? Math.max(...said) : null, differs: new Set(maxes).size > 1 || new Set(splits.map(partsKey)).size > 1, parts: split };
  });
}

/** What a template's box says for a line of a paper: its marks, or "G" for a line that takes a grade. */
const boxOf = (part: PaperPart) => (part.max === null ? "G" : String(part.max));

/** The exams that have a paper for any of these classes: what the school may choose from. */
export const examsToFill = (timetable: readonly TimetableExam[], classIds: readonly string[]) => timetable.filter((e) => papersOf(e, classIds).length > 0);

export interface Filled {
  draft: TemplateDraft;
  columns: string[];
  subjects: string[];
  /** What the school should look at before saving. */
  notes: string[];
}

export function fillFromTimetable(draft: TemplateDraft, timetable: readonly TimetableExam[], chosen: readonly string[], classIds: readonly string[]): Filled {
  const columns = draft.columns.map((c) => ({ ...c }));
  const subjects = draft.subjects.map((s) => ({ name: s.name, parts: s.parts.map((p) => ({ name: p.name, cells: [...p.cells] })) }));
  const added = { columns: [] as string[], subjects: [] as string[] };
  const notes: string[] = [];
  const exams = examsToFill(timetable, classIds).filter((e) => chosen.includes(e.name));

  // 1. A column for every chosen exam that has none.
  for (const exam of exams) {
    if (columnOfExam(columns, exam.name) >= 0) continue;
    if (columns.length >= MARKSHEET_LIMITS.columns) {
      notes.push(`No room for ${exam.name}: a sheet has up to ${MARKSHEET_LIMITS.columns} columns.`);
      continue;
    }
    const taken = new Set(columns.map((c) => keyOf(c.label)));
    let label = exam.name.slice(0, HEADING).trim();
    for (let n = 2; taken.has(keyOf(label)); n += 1) label = `${exam.name.slice(0, HEADING - 4).trim()} ${n}`;
    columns.push({ label, counts: "100", ...(label === exam.name ? {} : { exam: exam.name }) });
    subjects.forEach((s) => s.parts.forEach((p) => p.cells.push("")));
    added.columns.push(label);
  }

  /** Every column the timetable knows the exam of, chosen now or not. */
  const known = columns.map((_, i) => timetable.find((e) => columnOfExam(columns, e.name) === i));
  const chosenColumns = exams.map((e) => columnOfExam(columns, e.name)).filter((i) => i >= 0);

  // 2. A line for every subject of those exams that has none.
  const lineOf = new Map(subjects.map((s) => [keyOf(s.name), s]));
  const fresh = new Set<string>();
  for (const paper of exams.flatMap((e) => papersOf(e, classIds))) {
    const key = keyOf(paper.subject);
    if (lineOf.has(key)) continue;
    if (subjects.length >= MARKSHEET_LIMITS.subjects) {
      notes.push(`No room for ${paper.subject}: a sheet has up to ${MARKSHEET_LIMITS.subjects} subjects.`);
      continue;
    }
    // A subject whose papers were split in the timetable has those lines, in the order they first come (whichever exam says them); else one line.
    const names: string[] = [];
    for (const exam of known) {
      for (const part of exam ? (papersOf(exam, classIds).find((p) => keyOf(p.subject) === key)?.parts ?? []) : []) if (!names.some((n) => keyOf(n) === keyOf(part.name))) names.push(part.name);
    }
    const subject = { name: paper.subject, parts: (names.length > 0 ? names.slice(0, MARKSHEET_LIMITS.parts) : [""]).map((name) => ({ name, cells: columns.map(() => "") })) };
    subjects.push(subject);
    lineOf.set(key, subject);
    fresh.add(key);
    added.subjects.push(paper.subject);
  }

  // 3. The empty boxes of the chosen exams (and, on a new line, of every exam that has a paper in it).
  for (const [key, subject] of lineOf) {
    const targets = fresh.has(key) ? columns.map((_, i) => i) : chosenColumns;
    for (const i of targets) {
      const exam = known[i];
      const paper = exam && papersOf(exam, classIds).find((p) => keyOf(p.subject) === key);
      if (!exam || !paper) continue;
      const what = `${subject.name} in ${exam.name}`;
      const numbers = subject.parts.map((p) => p.cells[i]).filter((c) => !isEmpty(c) && !isGrade(c)).map(Number);
      if (!subject.parts.every((p) => isEmpty(p.cells[i]))) {
        const says = numbers.reduce((a, b) => a + b, 0);
        if (numbers.length > 0 && paper.max !== null && says !== paper.max) notes.push(`${what}: the timetable says out of ${paper.max}, the template says ${says}. Left as it was.`);
        continue;
      }
      const others = subject.parts.flatMap((p) => p.cells).filter((c) => !isEmpty(c));
      // A subject that takes grades only keeps taking grades.
      if (others.length > 0 && others.every(isGrade)) {
        subject.parts[0].cells[i] = "G";
        continue;
      }
      // The paper was split in the timetable and the template has lines of those names: each line takes its own box (a line the paper does not have stays empty).
      const named = paper.parts.length >= 2 ? subject.parts.filter((p) => paper.parts.some((x) => keyOf(x.name) === keyOf(p.name))) : [];
      if (named.length > 0) {
        for (const line of named) line.cells[i] = boxOf(paper.parts.find((x) => keyOf(x.name) === keyOf(line.name))!);
        if (paper.differs) notes.push(`${what}: the classes' papers are split differently. The first class's lines are written.`);
        continue;
      }
      const max = paper.max ?? NO_MAX;
      if (paper.max === null) notes.push(`${what}: the timetable does not say what it is out of. ${NO_MAX} is written; change it.`);
      if (paper.differs) notes.push(`${what}: the classes' papers are out of different marks. ${max} is written.`);
      if (subject.parts.length === 1) {
        subject.parts[0].cells[i] = String(max);
        continue;
      }
      // Several lines: split as another exam splits the same total, else all on the first line.
      const like = columns.findIndex((_, k) => k !== i && subject.parts.every((p) => !isEmpty(p.cells[k]) && !isGrade(p.cells[k])) && subject.parts.reduce((t, p) => t + Number(p.cells[k]), 0) === max);
      if (like >= 0) subject.parts.forEach((p) => (p.cells[i] = p.cells[like]));
      else {
        subject.parts[0].cells[i] = String(max);
        notes.push(`${what}: ${max} is written on the first line. Split it over the lines if you need to.`);
      }
    }
  }

  const written = new Set(exams.flatMap((e) => papersOf(e, classIds).map((p) => keyOf(p.subject))));
  const without = exams.length ? subjects.filter((s) => !written.has(keyOf(s.name))).map((s) => s.name) : [];
  if (without.length) notes.push(`No paper in the chosen exams for ${without.join(", ")}. Remove these lines if the class does not study them.`);
  if (added.columns.length) notes.push("A new column counts 100% towards the total. Change it if your school weighs its exams.");

  return { draft: { ...draft, columns, subjects }, ...added, notes };
}
