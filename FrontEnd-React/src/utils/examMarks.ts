/**
 * The boxes a teacher fills for one child in a paper: one number, or one box for each line the exam timetable splits the paper into
 * ("Written", "Oral"). The phone app keeps the same rules (school_mob_app/src/features/exams/model.ts), and the server has the last word.
 */
import type { MarkLine, MarksSheet, SentMarks } from "../types";
import { isHalfMark } from "./exams";

/** A subject with one box: the same list every time, so that it can be an effect's dependency. */
export const NO_LINES: MarkLine[] = [];

/** One box as typed. `grade` is one of the school's grades, chosen instead of a number; typing a number takes it off. */
export interface LineBox {
  marks: string;
  grade: string | null;
  /** Away for this line only; what was typed stays in the greyed box. */
  absent?: boolean;
}

export interface Entry {
  marks: string;
  /** Away for the whole paper, on a sheet with one box. On a sheet with lines each line says it (`allAbsent`). */
  absent: boolean;
  /** The grade of a sheet with one box. */
  grade?: string | null;
  /** One box per line of the sheet, when the sheet has lines. */
  parts?: LineBox[];
}

type Student = MarksSheet["students"][number];
type Saved = Pick<Student, "marks" | "absent" | "parts" | "grade">;

export const savedEntry = (s: Saved, lines: MarkLine[] = NO_LINES): Entry => ({
  marks: s.marks === null ? "" : String(s.marks),
  absent: s.absent && lines.length === 0,
  ...(lines.length === 0 && s.grade ? { grade: s.grade } : {}),
  ...(lines.length > 0
    ? {
        parts: lines.map((line) => {
          const p = s.parts?.find((x) => x.name === line.name);
          return { marks: p?.marks == null ? "" : String(p.marks), grade: p?.grade ?? null, ...(s.absent || p?.absent ? { absent: true } : {}) };
        }),
      }
    : {}),
});

/** One line Absent, or not: what was typed stays. */
export const lineAbsent = ({ marks, grade }: LineBox, absent: boolean): LineBox => ({ marks, grade, ...(absent ? { absent } : {}) });

/** Away for the paper: for every line whose day has come. */
export const allAbsent = (e: Entry, lines: MarkLine[] = NO_LINES): boolean => {
  const held = lines.flatMap((line, i) => (line.opens ? [] : [!!e.parts?.[i]?.absent]));
  return lines.length === 0 ? e.absent : held.length > 0 && held.every(Boolean);
};

/**
 * The Absent box ticked or unticked: what was typed stays in the boxes (greyed while the child is absent), so unticking by mistake loses nothing.
 * An absent child is sent as absent only, whatever the boxes hold. On a sheet with lines it is every line whose day has come.
 */
export const withAbsent = (e: Entry, absent: boolean, lines: MarkLine[] = NO_LINES): Entry =>
  lines.length === 0 ? { ...e, absent } : { ...e, parts: lines.map((line, i) => lineAbsent(e.parts?.[i] ?? { marks: "", grade: null }, line.opens ? false : absent)) };

/** What the lines add up to: what such a sheet is out of. */
export const outOfLines = (lines: MarkLine[]) => lines.reduce((total, line) => total + (line.max ?? 0), 0);

/** A child whose marks are one number although the sheet has lines (saved by an app from before the lines): left alone until lines are written. */
export const savedAsOneNumber = (s: Saved, lines: MarkLine[]) => lines.length > 0 && !s.absent && s.marks !== null && !s.parts?.length;

const filled = (box: LineBox) => !!box.absent || box.marks !== "" || !!box.grade;

export const isFilled = (e: Entry) => e.absent || (e.parts ? e.parts.some(filled) : e.marks !== "" || !!e.grade);

/** Whether a line of a child can be written: its day has come, and the child is open or that line still is (the oral of a child whose written is locked). */
export const lineOpen = (s: { open?: string[] }, line: MarkLine, childOpen: boolean) => !line.opens && (childOpen || !!s.open?.includes(line.name));

/** What is wrong with the lines as typed; null when they can be saved. A child's lines are filled all, or none; lines held on different days are filled apart. */
export function linesProblem(lines: MarkLine[], entries: Entry[]): string | null {
  const apart = lines.some((l) => l.date);
  for (const e of entries) {
    const boxes = e.parts ?? [];
    if (e.absent || !boxes.some(filled)) continue;
    if (!apart && lines.some((line, i) => (line.max === null ? !boxes[i]?.grade && !boxes[i]?.absent : !boxes[i] || !filled(boxes[i])))) return "Fill every box of a child, or leave all of them empty";
    for (let i = 0; i < lines.length; i += 1) {
      const { name, max } = lines[i];
      const { marks, grade, absent } = boxes[i];
      if (absent || max === null || grade || marks === "") continue;
      if (!isHalfMark(Number(marks))) return "Marks are whole or half marks";
      if (Number(marks) > max) return `${name} is out of ${max}`;
    }
  }
  return null;
}

/** What a child has now, in words: "40 / 50", "Grade A", "Written 60, Oral Absent", "Absent". */
export function marksWords(s: Saved, outOf: number | null): string {
  if (s.absent) return "Absent";
  const parts = (s.parts ?? []).filter((p) => p.absent || p.marks !== null || p.grade);
  if (parts.length > 0) return parts.map((p) => `${p.name} ${p.absent ? "Absent" : (p.grade ?? p.marks)}`).join(", ");
  if (s.grade) return `Grade ${s.grade}`;
  return s.marks === null ? "–" : `${s.marks}${outOf ? ` / ${outOf}` : ""}`;
}

/** What stops the new marks of a request from being sent; null when they can be. */
export function newMarksProblem(s: Saved, e: Entry, lines: MarkLine[], outOf: number | null): string | null {
  if (!isFilled(e) || JSON.stringify(e) === JSON.stringify(savedEntry(s, lines))) return "Write the new marks";
  if (lines.length > 0) return linesProblem(lines, [e]);
  if (e.absent || e.grade) return null;
  if (!isHalfMark(Number(e.marks))) return "Marks are whole or half marks";
  return outOf !== null && Number(e.marks) > outOf ? `Marks are out of ${outOf}` : null;
}

/**
 * One child as the server takes them; null: nothing is sent, and they keep what they have. On a sheet with lines only the children whose boxes
 * were changed are sent: one saved as a single number, or on other lines (a child who changed section), must not stop the rest being saved.
 */
export function sendOf(s: Saved & { id: string }, e: Entry, lines: MarkLine[] = NO_LINES): SentMarks | null {
  if (lines.length > 0 && JSON.stringify(e) === JSON.stringify(savedEntry(s, lines))) return null;
  if (e.absent) return { studentId: s.id, marks: null, absent: true };
  if (lines.length === 0) {
    if (e.grade) return { studentId: s.id, marks: null, grade: e.grade, absent: false };
    // A number (or nothing) in place of a saved grade says the grade is gone.
    return { studentId: s.id, marks: e.marks === "" ? null : Number(e.marks), absent: false, ...(s.grade ? { grade: null } : {}) };
  }
  return {
    studentId: s.id,
    marks: null,
    absent: false,
    parts: lines.map((line, i) => {
      const box = e.parts?.[i] ?? { marks: "", grade: null };
      if (box.absent) return { name: line.name, marks: null, grade: null, absent: true };
      return { name: line.name, marks: box.grade || box.marks === "" ? null : Number(box.marks), grade: box.grade, absent: false };
    }),
  };
}
