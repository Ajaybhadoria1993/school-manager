import { MarksheetTemplate, type IMarksheetTemplate } from "../../documents/models/MarksheetTemplate";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { asId } from "./dto";

/** One box a teacher fills for a child in a subject: "Written" out of 80, or "Oral" with a grade only (max null). */
export interface MarkLine {
  name: string;
  max: number | null;
}

/** The school's marksheet template of a class: the one the class is on, else one that names no class (A to Z), else none. */
export async function templateForClass(tenantId: string, classId: string): Promise<IMarksheetTemplate | null> {
  const school = asId(tenantId);
  const own = await MarksheetTemplate.findOne({ tenantId: school, classIds: asId(classId) }).lean();
  // A school with no saved template is drawn on the default with one line per subject, so it enters one box per subject: none here.
  return (own ?? (await MarksheetTemplate.findOne({ tenantId: school, classIds: { $size: 0 } }).sort({ nameKey: 1 }).lean())) as IMarksheetTemplate | null;
}

/** The column of a template that is this exam: the one that says so, else one with no exam chosen whose heading is the exam's name. -1: none. */
export function columnOfExam(columns: readonly { label: string; exam?: string | null }[], examName: string): number {
  const key = nameKeyOf(examName);
  const chosen = columns.findIndex((c) => !!c.exam && nameKeyOf(c.exam) === key);
  return chosen >= 0 ? chosen : columns.findIndex((c) => !c.exam && nameKeyOf(c.label) === key);
}

/** Whether the class's template takes this subject in this exam as a grade only ("G" in every box it has). */
export function gradesOnly(template: Pick<IMarksheetTemplate, "columns" | "subjects"> | null, examName: string, subjectName: string): boolean {
  if (!template) return false;
  const column = columnOfExam(template.columns, examName);
  if (column < 0) return false;
  const subject = template.subjects.find((s) => nameKeyOf(s.name) === nameKeyOf(subjectName));
  const boxes = (subject?.parts ?? []).map((p) => p.cells[column]).filter((b) => typeof b === "number" || b === "grade");
  return boxes.length > 0 && boxes.every((b) => b === "grade");
}

/** What one paper's boxes take: numbers, the school's grades, or whichever the teacher picks. */
export type Give = "marks" | "grades" | "either";

/**
 * The lines marks are entered on for one subject in one exam, as the class's template has them. A subject with one line in that exam (or with
 * grades only) is entered as one box, out of the paper's own marks: an empty list.
 */
export function linesOf(template: Pick<IMarksheetTemplate, "columns" | "subjects"> | null, examName: string, subjectName: string): MarkLine[] {
  if (!template) return [];
  const column = columnOfExam(template.columns, examName);
  if (column < 0) return [];
  const subject = template.subjects.find((s) => nameKeyOf(s.name) === nameKeyOf(subjectName));
  const lines = (subject?.parts ?? []).flatMap((p): MarkLine[] => {
    const box = p.cells[column];
    return typeof box === "number" ? [{ name: p.name, max: box }] : box === "grade" ? [{ name: p.name, max: null }] : [];
  });
  return lines.length > 1 && lines.some((l) => l.max !== null) ? lines : [];
}
