import { Types } from "mongoose";
import { Subject } from "../../subjects/models/Subject";
import { onPaper, takersOf } from "../../subjects/services/choices";
import { ExamMark } from "../models/ExamMark";
import { ExamPaper } from "../models/ExamPaper";
import { LIVE } from "./live";

/** What one exam says about one student, for the promotion list. */
export interface ExamVerdict {
  /** The marks got over what those papers are out of (an absent paper is 0 of its full marks, as everywhere else). A subject given as a grade is not in it, unless all of them are. */
  percent: number;
  /** The subjects under the pass percent, by name. */
  failed: string[];
  /** A subject of their class's papers has no marks yet: nothing can be said to be passed. */
  incomplete: boolean;
}

/**
 * Each student's result in one exam of the school (2026-12-04): a student fails when ANY paper they have a result in is under
 * `passPercent` of what it is out of. A student with no marks at all is not in the answer. Marks are read by student, so one who
 * changed class keeps them; what is missing is judged by the papers of the class they are in now.
 */
export async function examVerdicts(
  school: Types.ObjectId,
  examId: Types.ObjectId,
  students: { studentId: Types.ObjectId; classId: Types.ObjectId }[],
  passPercent: number
): Promise<Map<string, ExamVerdict>> {
  const [papers, marks] = await Promise.all([
    ExamPaper.find({ ...LIVE, tenantId: school, examId }).select("academicYearId classIds subjectId maxMarks gradeOnly").lean(),
    ExamMark.find({ tenantId: school, examId, studentId: { $in: students.map((s) => s.studentId) } }).select("paperId studentId marks absent outOf").lean(),
  ]);
  const subjects = await Subject.find({ tenantId: school, _id: { $in: papers.map((p) => p.subjectId) } }).select("name").lean();
  const nameOf = new Map(subjects.map((s) => [s._id.toString(), s.name]));
  const paperOf = new Map(papers.map((p) => [p._id.toString(), p]));
  const rowsOf = new Map<string, typeof marks>();
  for (const row of marks) rowsOf.set(row.studentId.toString(), [...(rowsOf.get(row.studentId.toString()) ?? []), row]);

  // A subject a child does not take neither fails them nor is waited for.
  const takers = papers.length > 0 ? await takersOf(school, papers[0].academicYearId, students.map((s) => s.studentId)) : null;

  const verdicts = new Map<string, ExamVerdict>();
  for (const student of students) {
    const id = student.studentId.toString();
    const counted = (rowsOf.get(student.studentId.toString()) ?? []).flatMap((row) => {
      const paper = paperOf.get(row.paperId.toString());
      const outOf = paper ? (row.outOf ?? paper.maxMarks ?? null) : null;
      const got = row.absent ? 0 : row.marks;
      return paper && outOf && got !== null && onPaper(takers!, id, paper.subjectId.toString(), row) ? [{ subjectId: paper.subjectId.toString(), got, outOf, grade: !!paper.gradeOnly }] : [];
    });
    if (counted.length === 0) continue;
    const numbers = counted.filter((c) => !c.grade);
    const added = numbers.length > 0 ? numbers : counted;
    const written = new Set(counted.map((c) => c.subjectId));
    const failed = new Set(counted.filter((c) => c.got * 100 < passPercent * c.outOf).map((c) => nameOf.get(c.subjectId) ?? "A subject"));
    verdicts.set(student.studentId.toString(), {
      percent: Math.round((added.reduce((sum, c) => sum + c.got, 0) / added.reduce((sum, c) => sum + c.outOf, 0)) * 100),
      failed: [...failed].sort(),
      incomplete: papers.some((p) => p.classIds.some((c) => c.equals(student.classId)) && takers!.takes(id, p.subjectId.toString()) && !written.has(p.subjectId.toString())),
    });
  }
  return verdicts;
}
