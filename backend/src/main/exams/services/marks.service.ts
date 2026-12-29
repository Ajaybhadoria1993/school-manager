import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { childrenOf } from "../../classroom/services/children";
import type { Caller } from "../../classroom/services/leave.service";
import { Notify } from "../../notifications/services/events";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Subject } from "../../subjects/models/Subject";
import { onPaper, takersOf } from "../../subjects/services/choices";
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
import { changeableUntil } from "../../requests/constants";
import { logByChild, logOf, pushLog, resultText, type MarkLogDto } from "../models/markLog";
import { ChangeRequestService } from "../../requests/services/changeRequest.service";
import { OUT_OF_LOCKED, changesNothing, changesResult, savesOf } from "./marksRules";
import { gradingOf, type IGradeRange } from "./grading";
import { linesOfPaper } from "./paperParts";
import { gradesOnly, linesOf, templateForClass, type Give, type MarkLine } from "./marksLines";
import { NO_MAX_MARKS, resultOf } from "./markResult";
import type { IExamMark } from "../models/ExamMark";
import { PUBLISHED } from "./published";
import { ExamRelease } from "../models/ExamRelease";
import { ExamPublish } from "../models/ExamPublish";

const NOT_THEIRS = () => ApiError.forbidden("Only this subject's teacher or the school enters these marks.", "NOT_THEIR_SUBJECT");

/** Until when `userId` may still change this result on their own (they entered it, within 15 minutes), or null. */
const markUntil = (r: Pick<IExamMark, "createdAt" | "enteredBy"> | undefined, userId: string) => changeableUntil(r && { createdAt: r.createdAt, uploadedBy: r.enteredBy?.userId }, userId);

const percentOf = (marks: number, max: number) => Math.round((marks / max) * 100);
const averageOf = (values: number[]) => (values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length));

/**
 * The lines of a sheet: the ones its marks were given on; none where whole marks are in; else the paper's own lines (2026-12-23: the school splits a paper in the
 * exam timetable), else as the class's marksheet template has them.
 */
async function sheetLines(tenantId: string, classId: string, examName: string, subjectName: string, rows: Pick<IExamMark, "marks" | "absent" | "parts">[], paper: Pick<IExamPaper, "parts">): Promise<MarkLine[]> {
  const kept = rows.find((r) => r.parts && r.parts.length > 0);
  if (kept) return kept.parts!.map((p) => ({ name: p.name, max: p.max ?? null }));
  if (rows.some((r) => !r.absent && r.marks !== null)) return [];
  const own = linesOfPaper(paper);
  if (own.length > 0) return own;
  return linesOf(await templateForClass(tenantId, classId), examName, subjectName);
}
/** What the boxes of one paper take: a grade only where the template says "G", else what the school admin chose. */
async function giveOf(tenantId: string, classId: string, examName: string, subjectName: string): Promise<{ give: Give; scale: IGradeRange[] }> {
  const [{ grades, entry }, template] = await Promise.all([gradingOf(tenantId), templateForClass(tenantId, classId)]);
  const give = gradesOnly(template, examName, subjectName) ? "grades" : entry === "teacher" ? "either" : entry;
  return { give, scale: grades };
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
  /** What the sheet is out of may be changed by the caller now (no marks in, their own minutes, or the school admin). */
  outOfOpen: boolean;
  students: { id: string; name: string; admissionNumber: string; rollNumber: number | null; marks: number | null; absent: boolean; locked: boolean; changeableUntil?: string; history: MarkLogDto[]; grade: string | null; parts: { name: string; marks: number | null; grade: string | null }[]; choose?: true }[];
  /** How many children of the class are not listed because they do not take this subject (2026-12-22). */
  skipped: number;
  /** The boxes of each child, from the school's marksheet template ("Written", "Oral"); empty: one box. */
  lines: MarkLine[];
  /** What the caller counts each grade as; empty until they have said. */
  scale: IGradeRange[];
  /** What the boxes take (2026-12-22): the school admin's choice, or grades where the template says so. */
  give: Give;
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
    const canWrite = mayEnterMarks(caller) && (await writesMarks(tenantId, caller, unit, { id: paper.subjectId.toString(), name: subjectName }, paper));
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
    // Only the children who take the subject (and any who were given marks in it before the choice changed).
    const takers = await takersOf(school, paper.academicYearId, children.map((c) => c.id));
    const subjectId = paper.subjectId.toString();
    const listed = children.filter((c) => onPaper(takers, c.id, subjectId, byChild.get(c.id)));
    const logs = logByChild(record?.markLog);
    const students = listed.map((c) => {
      const row = byChild.get(c.id);
      const until = markUntil(row, caller.userId);
      const parts = (row?.parts ?? []).map((p) => ({ name: p.name, marks: p.marks ?? null, grade: p.grade ?? null }));
      // The choice this subject is one of is not made for this child: the screen says so, the school sets it.
      const choose = takers.undecided(c.id, subjectId) ? { choose: true as const } : {};
      return { ...c, ...choose, marks: row?.marks ?? null, absent: row?.absent ?? false, locked: limited && !!row && !until, ...(limited && until ? { changeableUntil: until.toISOString() } : {}), history: logs.get(c.id) ?? [], grade: row?.grade ?? null, parts };
    });
    const entered = students.filter((c) => c.absent || c.marks !== null);
    const here = new Set(listed.map((c) => c.id));
    const [lines, { give, scale }] = await Promise.all([sheetLines(tenantId, unit.classId, exam?.name ?? "", subjectName, rows, paper), giveOf(tenantId, unit.classId, exam?.name ?? "", subjectName)]);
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
      outOfOpen: !limited || rows.every((r) => !!markUntil(r, caller.userId)),
      lines,
      scale,
      give,
      marked: entered.length,
      average: max === null ? null : averageOf(students.flatMap((c) => (c.marks !== null && !c.absent ? [percentOf(c.marks, max)] : []))),
      students,
      skipped: children.length - listed.length,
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
    if (!(await writesMarks(tenantId, caller, unit, { id: paper.subjectId.toString(), name: subject?.name ?? "A subject" }, paper))) throw NOT_THEIRS();

    const children = await childrenOf(tenantId, unit);
    const inClass = new Set(children.map((c) => c.id));
    // The rule is the server’s: a teacher enters the marks once and puts them right for 15 minutes (services/marksRules.ts).
    const sheetPlace = { tenantId: school, paperId: paper._id, classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null };
    const record = await ExamMarkSheet.findOne(sheetPlace).lean();
    const place = { classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null };
    const results = await ExamMark.find({ tenantId: school, paperId: paper._id, studentId: { $in: children.map((c) => asId(c.id)) } }).lean();
    const sheetRows = results.filter((r) => r.classId.equals(place.classId) && String(r.sectionId ?? "") === String(place.sectionId ?? ""));
    const savesBefore = savesOf(record, sheetRows.length > 0);
    const paperMax = paper.maxMarks ?? null;
    const examName = (await Exam.findOne({ _id: paper.examId, tenantId: school }).select("name").lean())?.name ?? "";
    const lines = await sheetLines(tenantId, unit.classId, examName, subject?.name ?? "A subject", sheetRows, paper);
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
    const { give, scale } = await giveOf(tenantId, input.classId, examName, subject?.name ?? "A subject");
    const given = sentList.map((m) => ({ studentId: m.studentId, ...resultOf(m, before.get(m.studentId), { lines, outOf, outOfBefore, scale, give }) }));
    // No child sent (line by line, only the changed ones are): there is nothing to write, unless the out-of of marks already in is being set.
    const nothingSent = given.length === 0 && (sheetRows.length === 0 || input.maxMarks === undefined);
    if (nothingSent || (savesBefore > 0 && changesNothing(given, sheetRows, outOf === outOfBefore))) {
      return MarksService.sheet(tenantId, caller, paperId, { classId: input.classId, sectionId: input.sectionId ?? "none" });
    }
    const limited = !(await ChangeRequestService.mayDecide(tenantId, caller));
    // A sheet with only absences on it has no marks to be out of anything yet when the lines are first filled.
    if (limited && sheetRows.length > 0 && outOf !== outOfBefore && !(parted && sheetRows.every((r) => r.absent)) && !sheetRows.every((r) => !!markUntil(r, caller.userId))) throw OUT_OF_LOCKED();
    if (outOf === null) throw NO_MAX_MARKS();
    if (toDay(paper.date) > todayInIndia()) throw ApiError.conflict("The marks are entered once the paper is held.", "PAPER_NOT_HELD");
    if (given.some((m) => !m.absent && m.marks !== null && m.marks > outOf)) throw invalid("marks", `Marks are out of ${outOf}`);
    if (given.some((m) => !inClass.has(m.studentId))) throw ApiError.badRequest("A child in this list is not in this class.", "NOT_IN_CLASS");
    // Nothing is written for a child who does not take the subject; taking away what is there is always allowed.
    const takers = await takersOf(school, paper.academicYearId, given.map((m) => m.studentId));
    const not = given.find((m) => (m.absent || m.marks !== null) && !onPaper(takers, m.studentId, paper.subjectId.toString(), before.get(m.studentId)));
    if (not) {
      const name = children.find((c) => c.id === not.studentId)?.name ?? "This child";
      throw ApiError.badRequest(`${name} does not take ${subject?.name ?? "this subject"}.`, "SUBJECT_NOT_TAKEN");
    }
    // The marks that stay must fit too.
    const sent = new Set(given.map((m) => m.studentId));
    const staying = sheetRows.filter((r) => !sent.has(r.studentId.toString()));
    const top = Math.max(0, ...staying.map((r) => r.marks ?? 0));
    if (top > outOf) throw invalid("maxMarks", `Marks up to ${top} are entered: it cannot be out of less than ${top}`);

    // A child's marks entered are locked after the 15 minutes of who entered them (docs/requests.md): each one changed takes a request the school admin accepted, used up by this save.
    const relocked = given.filter((m) => changesResult(m, before.get(m.studentId)) && !markUntil(before.get(m.studentId), caller.userId));
    if (limited && relocked.length > 0) {
      const names = new Map(children.map((c) => [c.id, c.name]));
      const what = relocked.length === 1 ? `The marks of ${names.get(relocked[0].studentId) ?? "this child"}` : "The marks of these children";
      await ChangeRequestService.unlockAll(tenantId, caller, relocked.map((m) => ({ kind: "marks", targetId: paper._id.toString(), part: m.studentId })), what);
    }
    const user = await User.findById(caller.userId).select("name").lean();
    const by = { name: user?.name ?? "The school", role: caller.role };
    const entrant = { userId: asId(caller.userId), ...by };
    // Kept only where it differs from the paper's, so a sheet that agrees with the paper follows it when the school changes it.
    // A sheet entered line by line always keeps its own: the paper's marks changed later must not move what the lines add up to.
    const own = lines.length === 0 && outOf === paperMax ? null : outOf;

    const operations = given.map((m) => {
      const filter = { tenantId: school, paperId: paper._id, studentId: asId(m.studentId) };
      const { marks, absent, grade, parts } = m;
      if (!absent && marks === null) return { deleteOne: { filter } };
      // Sent again as it was: it stays the one's who entered it.
      if (before.has(m.studentId) && !changesResult(m, before.get(m.studentId))) return { updateOne: { filter, update: { $set: { ...place, outOf: own } } } };
      return { updateOne: { filter, update: { $set: { academicYearId: paper.academicYearId, examId: paper.examId, ...place, marks, absent, grade, parts, outOf: own, enteredBy: entrant } }, upsert: true } };
    });
    if (operations.length > 0) await ExamMark.bulkWrite(operations);
    const wordsBefore = (id: string) => resultText(before.get(id), before.get(id)?.outOf ?? paperMax);
    const log = logOf(
      [
        ...given.map((m) => ({ studentId: m.studentId, from: wordsBefore(m.studentId), to: resultText(m, outOf) })),
        // The marks not sent are out of the new total too.
        ...staying.map((r) => ({ studentId: r.studentId.toString(), from: wordsBefore(r.studentId.toString()), to: resultText(r, outOf) })),
      ],
      caller,
      by.name
    );
    // One more save of this sheet; a sheet entered before the rule has no record yet and starts from the one save it had.
    await ExamMarkSheet.findOneAndUpdate(
      sheetPlace,
      { $inc: { saves: record ? 1 : savesBefore + 1 }, $set: { academicYearId: paper.academicYearId, examId: paper.examId, lastBy: by }, $setOnInsert: { firstBy: by }, ...pushLog(log) },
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
      const published = await ExamPublish.findOne({ tenantId: school, examId: paper.examId, classId: place.classId, sectionId: place.sectionId, ...PUBLISHED }).select("byChild").lean();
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
        toParents: !!published,
        // A class sent child by child: only the parents of the children sent hear it.
        ...(published?.byChild ? { onlyChildren: (await ExamRelease.find({ tenantId: school, examId: paper.examId, studentId: { $in: changed.map((c) => asId(c.id)) }, withdrawnAt: null }).select("studentId").lean()).map((r) => r.studentId.toString()) } : {}),
      });
    }
    return saved;
  }
}
