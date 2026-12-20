import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { childrenOf } from "../../classroom/services/children";
import type { Caller } from "../../classroom/services/leave.service";
import { Notify } from "../../notifications/services/events";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Subject } from "../../subjects/models/Subject";
import { resolveUnit, shownName } from "../../timetable/services/unit";
import { minutesToClock } from "../../timetable/time";
import { User } from "../../users/models/User";
import { Exam } from "../models/Exam";
import { ExamMark } from "../models/ExamMark";
import { ExamMarkSheet } from "../models/ExamMarkSheet";
import { ExamPaper, type IExamPaper } from "../models/ExamPaper";
import type { MarksSheetQuery, SaveExamMarksInput } from "../schemas/exams.schemas";
import { PAPER_NOT_FOUND, asId, ownOutOf, toDay } from "./dto";
import { EXAM_INACTIVE, LIVE, refuseClosedYear } from "./live";
import { mayEnterMarks, writesMarks } from "./markers";
import { ChangeRequestService } from "../../requests/services/changeRequest.service";
import { OUT_OF_LOCKED, changesNothing, changesResult, savesOf } from "./marksRules";
import { GradeScaleService } from "./gradeScale.service";
import { linesOf, templateForClass, type MarkLine } from "./marksLines";
import { NO_MAX_MARKS, resultOf } from "./markResult";
import type { IGradeRange } from "../models/GradeScale";
import type { IExamMark } from "../models/ExamMark";
import { PUBLISHED } from "./published";
import { ExamPublish } from "../models/ExamPublish";

const NOT_THEIRS = () => ApiError.forbidden("Only this subject's teacher or the school enters these marks.", "NOT_THEIR_SUBJECT");

const percentOf = (marks: number, max: number) => Math.round((marks / max) * 100);
const averageOf = (values: number[]) => (values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length));

/** The lines of a sheet: the ones its marks were given on; none where whole marks are in; else as the class's marksheet template has them. */
async function sheetLines(tenantId: string, classId: string, examName: string, subjectName: string, rows: Pick<IExamMark, "marks" | "absent" | "parts">[]): Promise<MarkLine[]> {
  const kept = rows.find((r) => r.parts && r.parts.length > 0);
  if (kept) return kept.parts!.map((p) => ({ name: p.name, max: p.max ?? null }));
  if (rows.some((r) => !r.absent && r.marks !== null)) return [];
  return linesOf(await templateForClass(tenantId, classId), examName, subjectName);
}
const totalOf = (lines: MarkLine[]) => lines.reduce((total, line) => total + (line.max ?? 0), 0);

/** The marks sheet of one class (or section) in one paper: each child with their marks or absence, and whether the caller may write. */
export interface MarksSheetDto {
  paperId: string;
  label: string;
  exam: { id: string; name: string };
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  endTime: string;
  maxMarks: number | null;
  topic: string | null;
  /** The paper's day has come (marks are entered from that day on). */
  held: boolean;
  canWrite: boolean;
  marked: number;
  average: number | null;
  /** When the marks were first entered and last saved, and by whom; null while nothing is entered. */
  entry: { enteredAt: string; editedAt: string; enteredBy: string; editedBy: string } | null;
  /**
   * The rule for this caller (services/marksRules.ts): held to it (`limited`), a child's marks entered are `locked`: changing them takes a request
   * the school admin accepts. The school admin (and the principal when allowed) is not held to it.
   */
  limited: boolean;
  students: { id: string; name: string; admissionNumber: string; rollNumber: number | null; marks: number | null; absent: boolean; locked: boolean; grade: string | null; parts: { name: string; marks: number | null; grade: string | null }[] }[];
  /** The boxes of each child, from the school's marksheet template ("Written", "Oral"); empty: one box. */
  lines: MarkLine[];
  /** What the caller counts each grade as; empty until they have said. */
  scale: IGradeRange[];
}

/** The marks of an exam (2026-11-06): entered class by class after a paper is held, by the subject's teacher, the class teacher or the school. */
export class MarksService {
  private static async paperFor(tenantId: string, paperId: string, classId: string): Promise<IExamPaper> {
    const paper = Types.ObjectId.isValid(paperId) ? await ExamPaper.findOne({ ...LIVE, _id: paperId, tenantId: asId(tenantId) }).lean() : null;
    // A paper that is not for this class is not this class's to see.
    if (!paper || !paper.classIds.some((c) => c.toString() === classId)) throw PAPER_NOT_FOUND();
    if (await Exam.exists({ _id: paper.examId, tenantId: asId(tenantId), inactiveAt: { $ne: null } })) throw EXAM_INACTIVE();
    return paper;
  }

  static async sheet(tenantId: string, caller: Caller, paperId: string, query: MarksSheetQuery): Promise<MarksSheetDto> {
    const paper = await MarksService.paperFor(tenantId, paperId, query.classId);
    const unit = await resolveUnit(tenantId, query.classId, query.sectionId === "none" ? null : query.sectionId);
    const school = asId(tenantId);
    const subject = await Subject.findOne({ _id: paper.subjectId, tenantId: school }).select("name").lean();
    const subjectName = subject?.name ?? "A subject";
    // The box is offered only to someone whose permission lets the marks be saved, as well as the class and the subject being theirs.
    const canWrite = mayEnterMarks(caller) && (await writesMarks(tenantId, caller, unit, { id: paper.subjectId.toString(), name: subjectName }));
    const place = { classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null };
    const children = await childrenOf(tenantId, unit);
    const [exam, written, record, decides] = await Promise.all([
      Exam.findOne({ _id: paper.examId, tenantId: school }).select("name").lean(),
      // The marks written on this sheet, and the marks of its children wherever they were written: a child who changed section keeps what they got.
      ExamMark.find({ tenantId: school, paperId: paper._id, $or: [place, { studentId: { $in: children.map((c) => asId(c.id)) } }] }).lean(),
      ExamMarkSheet.findOne({ tenantId: school, paperId: paper._id, ...place }).lean(),
      ChangeRequestService.mayDecide(tenantId, caller),
    ]);
    const rows = written.filter((r) => r.classId.equals(place.classId) && String(r.sectionId ?? "") === String(place.sectionId ?? ""));
    const limited = !decides;
    const byChild = new Map(written.map((r) => [r.studentId.toString(), r]));
    const students = children.map((c) => {
      const row = byChild.get(c.id);
      const parts = (row?.parts ?? []).map((p) => ({ name: p.name, marks: p.marks ?? null, grade: p.grade ?? null }));
      return { ...c, marks: row?.marks ?? null, absent: row?.absent ?? false, locked: limited && !!row, grade: row?.grade ?? null, parts };
    });
    const entered = students.filter((c) => c.absent || c.marks !== null);
    const here = new Set(children.map((c) => c.id));
    const [lines, { grades: scale }] = await Promise.all([sheetLines(tenantId, unit.classId, exam?.name ?? "", subjectName, rows), GradeScaleService.read(tenantId, caller)]);
    const max = lines.length > 0 ? totalOf(lines) : (ownOutOf(rows.filter((r) => here.has(r.studentId.toString()))) ?? paper.maxMarks ?? null);
    // Marks entered before the rule have no record: they were entered once, by the row that was written first.
    const earliest = rows.length > 0 ? rows.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b)) : null;
    const latest = rows.length > 0 ? rows.reduce((a, b) => (a.updatedAt >= b.updatedAt ? a : b)) : null;
    const entry = record
      ? { enteredAt: record.createdAt.toISOString(), editedAt: record.updatedAt.toISOString(), enteredBy: record.firstBy.name, editedBy: record.lastBy.name }
      : earliest && latest
        ? { enteredAt: earliest.createdAt.toISOString(), editedAt: latest.updatedAt.toISOString(), enteredBy: earliest.enteredBy.name, editedBy: latest.enteredBy.name }
        : null;
    return {
      paperId: paper._id.toString(),
      label: await shownName(tenantId, unit),
      exam: { id: paper.examId.toString(), name: exam?.name ?? "An exam" },
      subject: { id: paper.subjectId.toString(), name: subjectName },
      date: toDay(paper.date),
      startTime: minutesToClock(paper.start),
      endTime: minutesToClock(paper.start + paper.duration),
      maxMarks: max,
      topic: paper.topic ?? null,
      held: toDay(paper.date) <= todayInIndia(),
      canWrite,
      entry,
      limited,
      lines,
      scale,
      marked: entered.length,
      average: max === null ? null : averageOf(students.flatMap((c) => (c.marks !== null && !c.absent ? [percentOf(c.marks, max)] : []))),
      students,
    };
  }

  /**
   * Saves the marks of the children sent (the others keep theirs); marks and no absence, or neither, clears a child's result. `maxMarks` says what
   * this class's sheet is out of (2026-12-04): the whole sheet takes it, the paper and its other classes keep theirs.
   */
  static async save(tenantId: string, caller: Caller, paperId: string, input: SaveExamMarksInput): Promise<MarksSheetDto> {
    const paper = await MarksService.paperFor(tenantId, paperId, input.classId);
    await refuseClosedYear(tenantId, paper.academicYearId);
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId ?? null);
    const school = asId(tenantId);
    const subject = await Subject.findOne({ _id: paper.subjectId, tenantId: school }).select("name").lean();
    if (!(await writesMarks(tenantId, caller, unit, { id: paper.subjectId.toString(), name: subject?.name ?? "A subject" }))) throw NOT_THEIRS();

    const children = await childrenOf(tenantId, unit);
    const inClass = new Set(children.map((c) => c.id));
    // The rule is the server’s: a teacher enters the marks once and changes them once (services/marksRules.ts).
    const sheetPlace = { tenantId: school, paperId: paper._id, classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null };
    const record = await ExamMarkSheet.findOne(sheetPlace).lean();
    const place = { classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null };
    const results = await ExamMark.find({ tenantId: school, paperId: paper._id, studentId: { $in: children.map((c) => asId(c.id)) } }).lean();
    const sheetRows = results.filter((r) => r.classId.equals(place.classId) && String(r.sectionId ?? "") === String(place.sectionId ?? ""));
    const savesBefore = savesOf(record, sheetRows.length > 0);
    const paperMax = paper.maxMarks ?? null;
    const examName = (await Exam.findOne({ _id: paper.examId, tenantId: school }).select("name").lean())?.name ?? "";
    const lines = await sheetLines(tenantId, unit.classId, examName, subject?.name ?? "A subject", sheetRows);
    const linesMax = lines.length > 0 ? totalOf(lines) : null;
    // A child named twice counts once, by the last line.
    const sentList = [...new Map(input.marks.map((m) => [m.studentId, m])).values()];
    const parted = sentList.some((m) => m.parts && m.parts.length > 0);
    const invalid = (path: string, message: string) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path, message }]);
    if (parted && linesMax === null) throw invalid("parts", "This paper is not entered line by line");
    // Line by line, the sheet is out of what its lines add up to.
    const outOf = (parted ? linesMax : null) ?? input.maxMarks ?? ownOutOf(sheetRows) ?? linesMax ?? paperMax;
    // Save pressed again with nothing different is not a change (2026-12-08, the owner chose this): nothing is written, and a locked sheet
    // answers with itself instead of an error.
    const outOfBefore = ownOutOf(sheetRows) ?? paperMax;
    const before = new Map(results.map((r) => [r.studentId.toString(), r]));
    const { grades: scale } = await GradeScaleService.read(tenantId, caller);
    const given = sentList.map((m) => ({ studentId: m.studentId, ...resultOf(m, before.get(m.studentId), { lines, outOf, outOfBefore, scale }) }));
    if (savesBefore > 0 && changesNothing(given, sheetRows, outOf === outOfBefore)) {
      return MarksService.sheet(tenantId, caller, paperId, { classId: input.classId, sectionId: input.sectionId ?? "none" });
    }
    const limited = !(await ChangeRequestService.mayDecide(tenantId, caller));
    // A sheet with only absences on it has no marks to be out of anything yet when the lines are first filled.
    if (limited && sheetRows.length > 0 && outOf !== outOfBefore && !(parted && sheetRows.every((r) => r.absent))) throw OUT_OF_LOCKED();
    if (outOf === null) throw NO_MAX_MARKS();
    if (toDay(paper.date) > todayInIndia()) throw ApiError.conflict("The marks are entered once the paper is held.", "PAPER_NOT_HELD");
    if (given.some((m) => !m.absent && m.marks !== null && m.marks > outOf)) throw invalid("marks", `Marks are out of ${outOf}`);
    if (given.some((m) => !inClass.has(m.studentId))) throw ApiError.badRequest("A child in this list is not in this class.", "NOT_IN_CLASS");
    // The marks that stay must fit too.
    const sent = new Set(given.map((m) => m.studentId));
    const staying = sheetRows.filter((r) => !sent.has(r.studentId.toString()));
    const top = Math.max(0, ...staying.map((r) => r.marks ?? 0));
    if (top > outOf) throw invalid("maxMarks", `Marks up to ${top} are entered: it cannot be out of less than ${top}`);

    // A child's marks entered are locked (docs/requests.md): each one changed takes a request the school admin accepted, used up by this save.
    const relocked = given.filter((m) => changesResult(m, before.get(m.studentId)));
    if (limited && relocked.length > 0) {
      const names = new Map(children.map((c) => [c.id, c.name]));
      const what = relocked.length === 1 ? `The marks of ${names.get(relocked[0].studentId) ?? "this child"}` : "The marks of these children";
      await ChangeRequestService.unlockAll(tenantId, caller, relocked.map((m) => ({ kind: "marks", targetId: paper._id.toString(), part: m.studentId })), what);
    }
    const user = await User.findById(caller.userId).select("name").lean();
    const by = { name: user?.name ?? "The school", role: caller.role };
    // Kept only where it differs from the paper's, so a sheet that agrees with the paper follows it when the school changes it.
    const own = outOf === paperMax ? null : outOf;

    const operations = given.map((m) => {
      const filter = { tenantId: school, paperId: paper._id, studentId: asId(m.studentId) };
      const { marks, absent, grade, parts } = m;
      if (!absent && marks === null) return { deleteOne: { filter } };
      return { updateOne: { filter, update: { $set: { academicYearId: paper.academicYearId, examId: paper.examId, ...place, marks, absent, grade, parts, outOf: own, enteredBy: by } }, upsert: true } };
    });
    if (operations.length > 0) await ExamMark.bulkWrite(operations);
    // One more save of this sheet; a sheet entered before the rule has no record yet and starts from the one save it had.
    await ExamMarkSheet.findOneAndUpdate(
      sheetPlace,
      { $inc: { saves: record ? 1 : savesBefore + 1 }, $set: { academicYearId: paper.academicYearId, examId: paper.examId, lastBy: by }, $setOnInsert: { firstBy: by } },
      { upsert: true }
    );
    if (staying.length > 0) await ExamMark.updateMany({ tenantId: school, paperId: paper._id, studentId: { $in: staying.map((r) => r.studentId) } }, { $set: { outOf: own } });

    const saved = await MarksService.sheet(tenantId, caller, paperId, { classId: input.classId, sectionId: input.sectionId ?? "none" });
    // The parents of the children whose result is new or different hear it; saving the same again tells nobody.
    const nameOf = new Map(saved.students.map((c) => [c.id, c.name]));
    const changed = given
      .map((m) => ({ id: m.studentId, name: nameOf.get(m.studentId) ?? "Your child", marks: m.marks, absent: m.absent, grade: m.grade }))
      .filter((m) => {
        const was = before.get(m.id);
        if (!m.absent && m.marks === null) return false;
        // New or different marks, or the same marks now out of something else.
        return (was?.marks ?? null) !== m.marks || (was?.absent ?? false) !== m.absent || (was?.grade ?? null) !== m.grade || (!m.absent && (was?.outOf ?? paperMax) !== outOf);
      });
    if (changed.length > 0) {
      Notify.examMarksSaved(tenantId, caller.userId, {
        unit: { classId: unit.classId, sectionId: unit.sectionId, label: unit.label },
        examName: saved.exam.name,
        subjectName: saved.subject.name,
        date: saved.date,
        maxMarks: outOf,
        average: saved.average,
        by: by.name,
        changed,
        // The parents hear a mark only once the class is published (2026-12-17); before that only the class teacher and the school do.
        toParents: !!(await ExamPublish.exists({ tenantId: school, examId: paper.examId, classId: place.classId, sectionId: place.sectionId, ...PUBLISHED })),
      });
    }
    return saved;
  }
}
