import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { childrenOf } from "../../classroom/services/children";
import type { Caller } from "../../classroom/services/leave.service";
import { Notify } from "../../notifications/services/events";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Subject } from "../../subjects/models/Subject";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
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
import { OUT_OF_LOCKED, changesLocked, changesNothing, changesResult, isGiven, savesOf } from "./marksRules";
import { GRADE_OUT_OF, gradingOf, type IGradeRange } from "./grading";
import { datedParts, linesOfPaper, partDays, spanOf } from "./paperParts";
import type { Give, MarkLine } from "./marksLines";
import { NO_MAX_MARKS, resultOf } from "./markResult";
import type { IExamMark } from "../models/ExamMark";
import { PUBLISHED, sendsResults, shutIn, takeBackChanged } from "./published";
import { ExamRelease } from "../models/ExamRelease";
import { ExamPublish } from "../models/ExamPublish";

const NOT_THEIRS = () => ApiError.forbidden("Only this subject's teacher or the school enters these marks.", "NOT_THEIR_SUBJECT");

type Row = Pick<IExamMark, "createdAt" | "enteredBy" | "classId" | "sectionId">;

/**
 * The 15 minutes of `userId` on one sheet. `mark`: until when they may still change this result on their own (they entered it), or null; `line`: the same for one line,
 * as one filled later has minutes of its own. None for a class that is published (`shutIn`): the sheet's own, or the one the result was written in.
 */
async function minutesOf(school: Types.ObjectId, examId: Types.ObjectId, place: { classId: Types.ObjectId; sectionId: Types.ObjectId | null }, userId: string) {
  const shut = await shutIn(school, examId);
  const published = shut(place);
  const at = (r: Row, createdAt: Date) => (published || shut(r) ? null : changeableUntil({ createdAt, uploadedBy: r.enteredBy?.userId }, userId));
  return { published, mark: (r: Row | undefined) => (r ? at(r, r.createdAt) : null), line: (r: Row, line: { at?: Date | null }) => at(r, line.at ?? r.createdAt) };
}

const percentOf = (marks: number, max: number) => Math.round((marks / max) * 100);
const averageOf = (values: number[]) => (values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length));

/** The lines of a sheet: the ones its marks were given on; none where whole marks are in; else the paper's own (the school splits a paper in the exam timetable). */
function sheetLines(rows: Pick<IExamMark, "marks" | "absent" | "parts">[], paper: Pick<IExamPaper, "parts" | "date">): MarkLine[] {
  const kept = rows.find((r) => r.parts && r.parts.length > 0);
  if (!kept && rows.some((r) => !r.absent && r.marks !== null)) return [];
  const lines = kept ? kept.parts!.map((p) => ({ name: p.name, max: p.max ?? null })) : linesOfPaper(paper);
  // A paper with a line on another day says the days (an oral, a practical; 2027-01-01).
  const apart = datedParts(paper);
  if (apart.length === 0) return lines;
  const days = partDays(paper);
  const today = todayInIndia();
  return lines.map((l) => {
    const day = days.get(nameKeyOf(l.name)) ?? toDay(paper.date);
    return { ...l, ...(day !== toDay(paper.date) ? { date: day } : {}), ...(day > today ? { opens: day } : {}) };
  });
}
/** What the boxes take: what the exam timetable says of this paper (one from before it did: what the school had chosen), with the school's grades. */
async function giveOf(tenantId: string, paper: IExamPaper): Promise<{ give: Give; scale: IGradeRange[] }> {
  const { grades, entry } = await gradingOf(tenantId);
  const give: Give = paper.gradeOnly ? "grades" : paper.gradeOnly === false ? "marks" : entry === "teacher" ? "either" : entry;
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
  /** The class is published in this exam: what is entered is locked at once, with no 15 minutes (2027-01-01). */
  published: boolean;
  /** What the sheet is out of may be changed by the caller now (no marks in, their own minutes, or the school admin). */
  outOfOpen: boolean;
  students: { id: string; name: string; admissionNumber: string; rollNumber: number | null; marks: number | null; absent: boolean; locked: boolean; /** The lines of a locked child the caller may still write: those that were empty, or filled just now. */ open?: string[]; changeableUntil?: string; history: MarkLogDto[]; grade: string | null; parts: { name: string; marks: number | null; grade: string | null; /** Away for this line only. */ absent?: boolean }[]; choose?: true }[];
  /** How many children of the class are not listed because they do not take this subject (2026-12-22). */
  skipped: number;
  /** The boxes of each child, when the paper is split into lines in the exam timetable ("Written", "Oral"); empty: one box. */
  lines: MarkLine[];
  /** What the caller counts each grade as; empty until they have said. */
  scale: IGradeRange[];
  /** What the boxes take: marks or grades, as the exam timetable says. */
  give: Give;
  /** The subject is given as a grade: what `maxMarks` says is for apps from before, and is not shown. */
  gradeOnly: boolean;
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

  /** `trusted`: read after an accepted request was written, whoever teaches the class now. */
  static async sheet(tenantId: string, caller: Caller, paperId: string, query: MarksSheetQuery, trusted = false): Promise<MarksSheetDto> {
    const paper = await MarksService.paperFor(tenantId, paperId, query.classId);
    const unit = await resolveUnit(tenantId, query.classId, query.sectionId === "none" ? null : query.sectionId);
    const school = asId(tenantId);
    const subject = await Subject.findOne({ _id: paper.subjectId, tenantId: school }).select("name").lean();
    const subjectName = subject?.name ?? "A subject";
    // The box is offered only to someone whose permission lets the marks be saved, as well as the class and the subject being theirs.
    const canWrite = trusted || mayEnterMarks(caller) && (await writesMarks(tenantId, caller, unit, { id: paper.subjectId.toString(), name: subjectName }, paper));
    const place = { classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null };
    const children = await childrenOf(tenantId, unit);
    const [exam, written, record, decides, minutes] = await Promise.all([
      Exam.findOne({ _id: paper.examId, tenantId: school }).select("name").lean(),
      // The marks written on this sheet, and the marks of its children wherever they were written: a child who changed section keeps what they got.
      ExamMark.find({ tenantId: school, paperId: paper._id, $or: [place, { studentId: { $in: children.map((c) => asId(c.id)) } }] }).lean(),
      ExamMarkSheet.findOne({ tenantId: school, paperId: paper._id, ...place }).lean(),
      ChangeRequestService.mayDecide(tenantId, caller),
      minutesOf(school, paper.examId, place, caller.userId),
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
      const until = minutes.mark(row);
      const parts = (row?.parts ?? []).map((p) => ({ name: p.name, marks: p.marks ?? null, grade: p.grade ?? null, ...(p.absent ? { absent: true } : {}) }));
      // The choice this subject is one of is not made for this child: the screen says so, the school sets it.
      const locked = limited && !!row && !until;
      const open = locked && row.parts?.length ? row.parts.filter((p) => !isGiven(p) || !!minutes.line(row, p)).map((p) => p.name) : [];
      const choose = takers.undecided(c.id, subjectId) ? { choose: true as const } : {};
      return { ...c, ...choose, marks: row?.marks ?? null, absent: row?.absent ?? false, locked, ...(open.length > 0 ? { open } : {}), ...(limited && until ? { changeableUntil: until.toISOString() } : {}), history: logs.get(c.id) ?? [], grade: row?.grade ?? null, parts };
    });
    const entered = students.filter((c) => c.absent || c.marks !== null);
    const here = new Set(listed.map((c) => c.id));
    const lines = sheetLines(rows, paper);
    const { give, scale } = await giveOf(tenantId, paper);
    const max = paper.gradeOnly ? GRADE_OUT_OF : lines.length > 0 ? totalOf(lines) : (ownOutOf(rows.filter((r) => here.has(r.studentId.toString()))) ?? paper.maxMarks ?? null);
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
      held: spanOf(paper).first <= todayInIndia(),
      canWrite,
      entry,
      limited,
      published: minutes.published,
      outOfOpen: !limited || rows.every((r) => !!minutes.mark(r)),
      lines,
      scale,
      give,
      gradeOnly: !!paper.gradeOnly,
      marked: entered.length,
      average: max === null || paper.gradeOnly ? null : averageOf(students.flatMap((c) => (c.marks !== null && !c.absent ? [percentOf(c.marks, max)] : []))),
      students,
      skipped: children.length - listed.length,
    };
  }

  /**
   * Everything checked before marks are written, and what is to be written for each child. `same`: nothing would change. A change request is checked with it when it is
   * sent (services/askedMarks.ts); `trusted`: one the school accepted, so whose subject it is and the lock are not asked again.
   */
  static async prepare(tenantId: string, caller: Caller, paperId: string, input: SaveExamMarksInput, trusted = false) {
    const paper = await MarksService.paperFor(tenantId, paperId, input.classId);
    await refuseClosedYear(tenantId, paper.academicYearId);
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId ?? null);
    const school = asId(tenantId);
    const subject = await Subject.findOne({ _id: paper.subjectId, tenantId: school }).select("name").lean();
    if (!trusted && !(await writesMarks(tenantId, caller, unit, { id: paper.subjectId.toString(), name: subject?.name ?? "A subject" }, paper))) throw NOT_THEIRS();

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
    const lines = sheetLines(sheetRows, paper);
    const linesMax = lines.length > 0 ? totalOf(lines) : null;
    // A child named twice counts once, by the last line.
    const sentList = [...new Map(input.marks.map((m) => [m.studentId, m])).values()];
    const parted = sentList.some((m) => m.parts && m.parts.length > 0);
    const invalid = (path: string, message: string) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path, message }]);
    if (parted && linesMax === null) throw invalid("parts", "This paper is not entered line by line");
    // Line by line, the sheet is out of what its lines add up to.
    const outOf = paper.gradeOnly ? GRADE_OUT_OF : (parted ? linesMax : null) ?? input.maxMarks ?? ownOutOf(sheetRows) ?? linesMax ?? paperMax;
    // Save pressed again with nothing different is not a change (2026-12-08, the owner chose this): nothing is written, and a locked sheet
    // answers with itself instead of an error.
    const outOfBefore = ownOutOf(sheetRows) ?? paperMax;
    const before = new Map(results.map((r) => [r.studentId.toString(), r]));
    const { give, scale } = await giveOf(tenantId, paper);
    const given = sentList.map((m) => ({ studentId: m.studentId, ...resultOf(m, before.get(m.studentId), { lines, outOf, outOfBefore, scale, give, gradeOnly: !!paper.gradeOnly }) }));
    // No child sent (line by line, only the changed ones are): there is nothing to write, unless the out-of of marks already in is being set.
    const nothingSent = given.length === 0 && (sheetRows.length === 0 || input.maxMarks === undefined);
    if (nothingSent || (savesBefore > 0 && changesNothing(given, sheetRows, outOf === outOfBefore))) return { same: true as const };
    const limited = !trusted && !(await ChangeRequestService.mayDecide(tenantId, caller));
    const minutes = await minutesOf(school, paper.examId, place, caller.userId);
    // A sheet with only absences on it has no marks to be out of anything yet when the lines are first filled.
    if (limited && sheetRows.length > 0 && outOf !== outOfBefore && !(parted && sheetRows.every((r) => r.absent)) && !sheetRows.every((r) => !!minutes.mark(r))) throw OUT_OF_LOCKED();
    if (outOf === null) throw NO_MAX_MARKS();
    if (spanOf(paper).first > todayInIndia()) throw ApiError.conflict("The marks are entered once the paper is held.", "PAPER_NOT_HELD");
    if (given.some((m) => !m.absent && m.marks !== null && m.marks > outOf)) throw invalid("marks", `Marks are out of ${outOf}`);
    if (given.some((m) => !inClass.has(m.studentId))) throw ApiError.badRequest("A child in this list is not in this class.", "NOT_IN_CLASS");
    // Nothing is written for a child who does not take the subject; taking away what is there is always allowed.
    const takers = await takersOf(school, paper.academicYearId, given.map((m) => m.studentId));
    const not = given.find((m) => (m.absent || m.marks !== null || m.parts.length > 0) && !onPaper(takers, m.studentId, paper.subjectId.toString(), before.get(m.studentId)));
    if (not) {
      const name = children.find((c) => c.id === not.studentId)?.name ?? "This child";
      throw ApiError.badRequest(`${name} does not take ${subject?.name ?? "this subject"}.`, "SUBJECT_NOT_TAKEN");
    }
    // The marks that stay must fit too.
    const sent = new Set(given.map((m) => m.studentId));
    const staying = sheetRows.filter((r) => !sent.has(r.studentId.toString()));
    const top = Math.max(0, ...staying.map((r) => r.marks ?? 0));
    if (top > outOf) throw invalid("maxMarks", `Marks up to ${top} are entered: it cannot be out of less than ${top}`);
    return { same: false as const, paper, unit, school, children, sheetPlace, place, record, savesBefore, paperMax, lines, outOf, before, given, limited, minutes, staying };
  }

  /**
   * Saves the marks of the children sent (the others keep theirs); marks and no absence, or neither, clears a child's result. `maxMarks` says what
   * this class's sheet is out of (2026-12-04): the whole sheet takes it, the paper and its other classes keep theirs. `accepted`: the marks are those of
   * a request someone accepted having seen them (2027-01-01); `caller` is the teacher who asked, and `sends` whether who accepted sends results to the parents.
   */
  static async save(tenantId: string, caller: Caller, paperId: string, input: SaveExamMarksInput, accepted?: { by: string; sends: boolean }): Promise<MarksSheetDto> {
    const ready = await MarksService.prepare(tenantId, caller, paperId, input, !!accepted);
    const where = { classId: input.classId, sectionId: input.sectionId ?? "none" };
    if (ready.same) return MarksService.sheet(tenantId, caller, paperId, where, !!accepted);
    const { paper, unit, school, children, sheetPlace, place, record, savesBefore, paperMax, lines, outOf, before, given, limited, minutes, staying } = ready;

    // A child's marks entered are locked after the 15 minutes of who entered them, and from Publish on (docs/requests.md): each one changed takes a request the school admin accepted, used up by this save.
    const relocked = given.filter((m) => {
      const was = before.get(m.studentId);
      return !!was && changesResult(m, was) && !minutes.mark(was) && changesLocked(m, was, (line) => !!minutes.line(was, line));
    });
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
      if (!absent && marks === null && parts.length === 0) return { deleteOne: { filter } };
      // Sent again as it was: it stays the one's who entered it.
      if (before.has(m.studentId) && !changesResult(m, before.get(m.studentId))) return { updateOne: { filter, update: { $set: { ...place, outOf: own } } } };
      return { updateOne: { filter, update: { $set: { academicYearId: paper.academicYearId, examId: paper.examId, ...place, marks, absent, grade, parts, outOf: own, enteredBy: entrant } }, upsert: true } };
    });
    // A result the parents already see is taken back before a teacher's mark is written: the school checks it and sends it again. Whoever sends results has checked it themselves.
    const touched = given.filter((m) => (before.has(m.studentId) ? changesResult(m, before.get(m.studentId)) : m.absent || m.marks !== null || m.parts.length > 0)).map((m) => m.studentId);
    const takenBack = (accepted ? accepted.sends : sendsResults(caller)) ? [] : await takeBackChanged(school, paper.examId, touched);
    if (operations.length > 0) await ExamMark.bulkWrite(operations);
    const wordsBefore = (id: string) => resultText(before.get(id), before.get(id)?.outOf ?? paperMax);
    const log = logOf(
      [
        ...given.map((m) => ({ studentId: m.studentId, from: wordsBefore(m.studentId), to: resultText(m, outOf) })),
        // The marks not sent are out of the new total too.
        ...staying.map((r) => ({ studentId: r.studentId.toString(), from: wordsBefore(r.studentId.toString()), to: resultText(r, outOf) })),
      ],
      caller,
      by.name,
      new Date(),
      accepted?.by
    );
    // One more save of this sheet; a sheet entered before the rule has no record yet and starts from the one save it had.
    await ExamMarkSheet.findOneAndUpdate(
      sheetPlace,
      { $inc: { saves: record ? 1 : savesBefore + 1 }, $set: { academicYearId: paper.academicYearId, examId: paper.examId, lastBy: by }, $setOnInsert: { firstBy: by }, ...pushLog(log) },
      { upsert: true }
    );
    if (staying.length > 0) await ExamMark.updateMany({ tenantId: school, paperId: paper._id, studentId: { $in: staying.map((r) => r.studentId) } }, { $set: { outOf: own } });

    const saved = await MarksService.sheet(tenantId, caller, paperId, where, !!accepted);
    // The parents of the children whose result is new or different hear it; saving the same again tells nobody.
    const nameOf = new Map(saved.students.map((c) => [c.id, c.name]));
    if (takenBack.length > 0) {
      Notify.resultsTakenBack(tenantId, caller.userId, {
        unit: { classId: unit.classId, sectionId: unit.sectionId, label: saved.label },
        exam: saved.exam,
        subjectName: saved.subject.name,
        children: takenBack.map((id) => children.find((c) => c.id === id)?.name ?? "A child"),
        by: by.name,
      });
    }
    const changed = given
      .map((m) => ({ id: m.studentId, name: nameOf.get(m.studentId) ?? "Your child", marks: m.marks, absent: m.absent, grade: m.grade, ...(m.grade && m.parts.length > 0 ? { lines: resultText(m, outOf) } : {}) }))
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
