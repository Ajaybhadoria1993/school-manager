/**
 * The boxes a teacher fills for one child in a paper: one number, or one box for each line the school's marksheet template has for the subject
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
}

export interface Entry {
  marks: string;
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
  absent: s.absent,
  ...(lines.length === 0 && s.grade ? { grade: s.grade } : {}),
  ...(lines.length > 0
    ? {
        parts: lines.map((line) => {
          const p = s.parts?.find((x) => x.name === line.name);
          return { marks: p?.marks == null ? "" : String(p.marks), grade: p?.grade ?? null };
        }),
      }
    : {}),
});

/**
 * The Absent box ticked or unticked: what was typed stays in the boxes (greyed while the child is absent), so unticking by mistake loses nothing.
 * An absent child is sent as absent only, whatever the boxes hold.
 */
export const withAbsent = (e: Entry, absent: boolean): Entry => ({ ...e, absent });

/** What the lines add up to: what such a sheet is out of. */
export const outOfLines = (lines: MarkLine[]) => lines.reduce((total, line) => total + (line.max ?? 0), 0);

/** A child whose marks are one number although the sheet has lines (saved by an app from before the lines): left alone until lines are written. */
export const savedAsOneNumber = (s: Saved, lines: MarkLine[]) => lines.length > 0 && !s.absent && s.marks !== null && !s.parts?.length;

const filled = (box: LineBox) => box.marks !== "" || !!box.grade;

export const isFilled = (e: Entry) => e.absent || (e.parts ? e.parts.some(filled) : e.marks !== "" || !!e.grade);

/** What is wrong with the lines as typed; null when they can be saved. A child's lines are filled all, or none. */
export function linesProblem(lines: MarkLine[], entries: Entry[]): string | null {
  for (const e of entries) {
    const boxes = e.parts ?? [];
    if (e.absent || !boxes.some(filled)) continue;
    if (lines.some((line, i) => (line.max === null ? !boxes[i]?.grade : !boxes[i] || !filled(boxes[i])))) return "Fill every box of a child, or leave all of them empty";
    for (let i = 0; i < lines.length; i += 1) {
      const { name, max } = lines[i];
      const { marks, grade } = boxes[i];
      if (max === null || grade) continue;
      if (!isHalfMark(Number(marks))) return "Marks are whole or half marks";
      if (Number(marks) > max) return `${name} is out of ${max}`;
    }
  }
  return null;
}

/**
 * One child as the server takes them; null: nothing is sent, and they keep what they have. On a sheet with lines only the children whose boxes
 * were changed are sent: one saved as a single number, or on other lines (a child who changed section), must not stop the rest being saved.
 */
export function sendOf(s: Student, e: Entry, lines: MarkLine[] = NO_LINES): SentMarks | null {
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
      return { name: line.name, marks: box.grade || box.marks === "" ? null : Number(box.marks), grade: box.grade };
    }),
  };
}
