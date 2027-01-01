import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { ClassTest } from "../../classroom/models/ClassWork";
import type { Caller } from "../../classroom/services/access";
import { WorkService } from "../../classroom/services/work.service";
import { resultText } from "../../exams/models/markLog";
import { ExamMark } from "../../exams/models/ExamMark";
import { ExamPaper } from "../../exams/models/ExamPaper";
import type { GivenMarks } from "../../exams/schemas/exams.schemas";
import { LIVE } from "../../exams/services/live";
import { mayEnterMarks } from "../../exams/services/markers";
import { MarksService } from "../../exams/services/marks.service";
import { changesLocked, changesResult, isGiven, type MarkResult } from "../../exams/services/marksRules";
import { sendsResults } from "../../exams/services/published";
import { placesOf } from "../../students/services/shared";
import type { IChangeRequest, INewMarks } from "../models/ChangeRequest";
import type { ChangeTarget } from "./changeRequest.service";

/**
 * A request for a child's marks carries the new marks (2027-01-01, the owner): the school admin accepts a number they have seen, and it is written
 * the moment they accept, so the teacher has nothing left to change. The marks are checked when the request is sent, by the rules of saving them, and
 * again when it is accepted.
 */

const asId = (id: string) => new Types.ObjectId(id);
const NOT_FOUND = () => ApiError.notFound("There is nothing like this to change", "REQUEST_TARGET_NOT_FOUND");
const NO_PERMISSION = () => ApiError.forbidden("You do not have permission to do this", "FORBIDDEN");
const SAME_MARKS = () => ApiError.conflict("These are the marks already there. Write the new marks.", "SAME_MARKS");
const NO_NEW_MARKS = () => ApiError.badRequest("Write the new marks, or Absent.", "NEW_MARKS_MISSING");
const MARKS_MOVED_ON = (now: string | null) => ApiError.conflict(`These marks were changed after this request was sent: now ${now ?? "nothing is entered"}. Decline this request.`, "MARKS_MOVED_ON");

/** Lines left empty in the request stay as they are: the oral may have been filled while the request waited. */
const withKept = (sent: GivenMarks, now: Pick<MarkResult, "parts">): GivenMarks =>
  sent.absent || !sent.parts
    ? sent
    : {
        ...sent,
        parts: sent.parts.map((p) => {
          const kept = isGiven(p) ? undefined : now.parts.find((o) => o.name === p.name && isGiven(o));
          return kept ? { name: p.name, marks: kept.marks, grade: kept.grade, absent: !!kept.absent } : p;
        }),
      };

const resultOfRow = (r: { marks?: number | null; absent?: boolean; grade?: string | null; parts?: MarkResult["parts"] }): MarkResult => ({
  marks: r.marks ?? null,
  absent: r.absent ?? false,
  grade: r.grade ?? null,
  parts: (r.parts ?? []).map((p) => ({ name: p.name, max: p.max ?? null, marks: p.marks ?? null, grade: p.grade ?? null, ...(p.absent ? { absent: true } : {}) })),
});

/** The child's marks in a paper, and the class (section) whose sheet they are on now. */
async function examMarkOf(tenantId: string, paperId: string, studentId: string) {
  const school = asId(tenantId);
  const [paper, mark] = await Promise.all([
    ExamPaper.findOne({ ...LIVE, tenantId: school, _id: asId(paperId) }).select("academicYearId maxMarks").lean(),
    ExamMark.findOne({ tenantId: school, paperId: asId(paperId), studentId: asId(studentId) }).lean(),
  ]);
  if (!paper) throw NOT_FOUND();
  if (!mark) return null;
  const at = (await placesOf(school, paper.academicYearId, [mark.studentId])).get(studentId);
  return {
    row: resultOfRow(mark),
    words: resultText(mark, mark.outOf ?? paper.maxMarks ?? null),
    place: at ? { classId: at.classId, sectionId: at.sectionId } : { classId: mark.classId.toString(), sectionId: mark.sectionId?.toString() ?? null },
  };
}

async function testMarkOf(tenantId: string, testId: string, studentId: string) {
  const test = await ClassTest.findOne({ tenantId: asId(tenantId), _id: asId(testId) }).select("marks maxMarks").lean();
  if (!test) throw NOT_FOUND();
  const mark = test.marks.find((m) => m.studentId.toString() === studentId);
  return { row: resultOfRow(mark ?? {}), words: resultText(mark, test.maxMarks), outOf: test.maxMarks };
}

/** A class test takes a number or Absent: nothing else is heard. */
const testRow = (studentId: string, sent: GivenMarks) => ({ studentId, marks: sent.absent ? null : sent.marks, absent: sent.absent });

/** The new marks of a request as they are kept with it, once they pass every rule of saving them. */
export async function checkNewMarks(tenantId: string, caller: Caller, target: ChangeTarget, sent: GivenMarks): Promise<INewMarks> {
  if (!Types.ObjectId.isValid(target.targetId) || !Types.ObjectId.isValid(target.part)) throw NOT_FOUND();
  if (target.kind === "test_marks") {
    if (!caller.permissions?.includes("classwork.manage")) throw NO_PERMISSION();
    const now = await testMarkOf(tenantId, target.targetId, target.part);
    const next = testRow(target.part, sent);
    if (!next.absent && next.marks === null) throw NO_NEW_MARKS();
    await WorkService.prepareMarks(tenantId, caller, target.targetId, { marks: [next] });
    const to = resultText(next, now.outOf)!;
    if (!now.words || now.words === to) throw SAME_MARKS();
    return { sent: { marks: next.marks, absent: next.absent }, was: now.row, outOf: now.outOf, from: now.words, to };
  }
  if (!mayEnterMarks(caller)) throw NO_PERMISSION();
  const now = await examMarkOf(tenantId, target.targetId, target.part);
  if (!now) throw NOT_FOUND();
  const ready = await MarksService.prepare(tenantId, caller, target.targetId, { ...now.place, marks: [{ studentId: target.part, ...withKept(sent, now.row) }] });
  if (ready.same) throw SAME_MARKS();
  const next = ready.given[0];
  const to = resultText(next, ready.outOf);
  if (!to) throw NO_NEW_MARKS();
  if (!changesResult(next, now.row)) throw SAME_MARKS();
  return { sent, was: now.row, outOf: ready.outOf, from: now.words ?? "-", to };
}

/** Writes the marks of an accepted request, as the teacher who asked; refused when they are not what the request was about any more. Answers what they are now, in words. */
export async function applyNewMarks(tenantId: string, decider: Caller & { name: string }, request: IChangeRequest): Promise<string> {
  const asked = request.newMarks!;
  const teacher: Caller = { userId: request.requestedBy.userId.toString(), role: request.requestedBy.role };
  const targetId = request.targetId.toString();
  const was = asked.was as MarkResult;
  if (request.kind === "test_marks") {
    const now = await testMarkOf(tenantId, targetId, request.part);
    if (now.words === asked.to) return asked.to;
    if (changesResult(now.row, was) || now.outOf !== asked.outOf) throw MARKS_MOVED_ON(now.words);
    await WorkService.saveMarks(tenantId, teacher, targetId, { marks: [testRow(request.part, asked.sent)] }, { by: decider.name });
    return asked.to;
  }
  const now = await examMarkOf(tenantId, targetId, request.part);
  if (now?.words === asked.to) return asked.to;
  // A line filled since is no change of what the request is about.
  if (!now || (changesResult(now.row, was) && changesLocked(now.row, was, () => false))) throw MARKS_MOVED_ON(now?.words ?? null);
  const input = { ...now.place, marks: [{ studentId: request.part, ...withKept(asked.sent, now.row) }] };
  const ready = await MarksService.prepare(tenantId, teacher, targetId, input, true);
  if (ready.same) return now.words ?? asked.to;
  // 45 out of 50 is not 45 out of 100.
  if (ready.outOf !== asked.outOf) throw MARKS_MOVED_ON(now.words);
  await MarksService.save(tenantId, teacher, targetId, input, { by: decider.name, sends: sendsResults(decider) });
  return resultText(ready.given[0], ready.outOf) ?? asked.to;
}
