import type { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Notify } from "../../notifications/services/events";
import { clockToMinutes, overlaps, spanWords } from "../../timetable/time";
import { Exam, type IExam } from "../models/Exam";
import { ExamChapterFile } from "../models/ExamChapterFile";
import { ExamChapters } from "../models/ExamChapters";
import { ExamMark } from "../models/ExamMark";
import { ExamPaper, type IExamPaper } from "../models/ExamPaper";
import type { ExamTimingInput } from "../schemas/exams.schemas";
import { audienceOf, schoolLayout } from "./audience";
import { asId, toDay, type ExamDetailDto } from "./dto";
import { ExamService } from "./exam.service";
import { heldPapers } from "./held";
import { LIVE, inactiveExamIds } from "./live";
import { PaperService, onDays, rowsOf } from "./paper.service";

type NamedClass = { id: string; name: string; order: number };
const idsOf = (p: Pick<IExamPaper, "classIds">) => p.classIds.map(String);

/**
 * The time of an exam (2027-01-01, the owner: "default sab mein ek hi timing ho jayegi, aur chahte ho to kisi ek class ki time alag"): one for all its classes, and a class
 * may have its own. Each paper keeps its own hours, which everything else reads; setting a time writes it on the papers of those classes that are not over. docs/exams.md.
 */
export class TimingService {
  /**
   * For one class: its own time from now on. For all: the common time; the classes that have their own keep it, but the class it was set from (`classId`) goes back to the
   * common one. Everything is checked before anything is written, and the same again changes nothing.
   */
  static async set(tenantId: string, examId: string, input: ExamTimingInput, actorId: string): Promise<ExamDetailDto> {
    const school = asId(tenantId);
    const exam = await ExamService.find(tenantId, examId);
    const start = clockToMinutes(input.startTime)!;
    const duration = clockToMinutes(input.endTime)! - start;
    const classes: NamedClass[] = audienceOf(exam, await schoolLayout(tenantId)).classes;
    if (input.classId && !classes.some((c) => c.id === input.classId)) throw invalidClass();
    PaperService.checkRows(exam, [{ subjectId: "", date: toDay(exam.startDate), start, duration }], (_i, field) => (field === "durationMinutes" ? "endTime" : field));

    const others = (exam.classTimings ?? []).filter((t) => t.classId.toString() !== input.classId);
    const apart = new Set(others.map((t) => t.classId.toString()));
    const moving = input.for === "class" ? classes.filter((c) => c.id === input.classId) : classes.filter((c) => !apart.has(c.id));
    const targets = new Set(moving.map((c) => c.id));
    const stays = new Set(classes.filter((c) => !targets.has(c.id)).map((c) => c.id));

    const papers = await ExamPaper.find({ tenantId: school, examId: exam._id, classIds: { $in: moving.map((c) => asId(c.id)) } }).lean();
    const over = await heldPapers(school, papers);
    const open = papers.filter((p) => !over.has(p._id.toString()) && (p.start !== start || p.duration !== duration));
    // A paper taken off takes the time too, so that it comes back at it; one it shares with a class that stays is left.
    const whole = open.filter((p) => !idsOf(p).some((c) => stays.has(c)));
    const shared = open.filter((p) => !p.inactiveAt && !whole.includes(p));
    await TimingService.sharedAreFree(school, shared);
    const live = [...whole.filter((p) => !p.inactiveAt), ...shared];
    await TimingService.noClash(exam, moving, live, start, duration);

    const time = { start, duration };
    await Exam.updateOne({ _id: exam._id, tenantId: school }, { $set: input.for === "class" ? { classTimings: [...others, { classId: asId(input.classId!), ...time }] } : { timing: time, classTimings: others } });
    await ExamPaper.updateMany({ tenantId: school, _id: { $in: whole.map((p) => p._id) } }, { $set: time });
    for (const paper of shared) await TimingService.splitOff(school, paper, idsOf(paper).filter((c) => targets.has(c)).map(asId), time);

    const told = moving.filter((c) => live.some((p) => idsOf(p).includes(c.id)));
    if (told.length > 0) Notify.examTime(tenantId, actorId, { exam: { id: exam._id.toString(), name: exam.name }, yearId: exam.academicYearId, classes: told, time: spanWords({ start, end: start + duration }) });
    return ExamService.get(tenantId, examId);
  }

  /** A paper written together with a class that keeps its time is parted for these classes, which marks already in it do not allow. */
  private static async sharedAreFree(school: Types.ObjectId, shared: IExamPaper[]): Promise<void> {
    if (shared.length > 0 && (await ExamMark.exists({ tenantId: school, paperId: { $in: shared.map((p) => p._id) } }))) {
      throw ApiError.conflict("Marks are entered for a paper these classes write together: its time cannot be changed for some of them", "PAPER_HAS_MARKS");
    }
  }

  /** At one time, two papers of a class on one day would be written together: refused, unless nobody takes both (the paper's own rule). */
  private static async noClash(exam: IExam, classes: NamedClass[], papers: IExamPaper[], start: number, duration: number): Promise<void> {
    if (papers.length === 0) return;
    // What each takes of the days at the new time; an oral with its own time keeps it.
    const after = papers.map((p) => ({ classes: idsOf(p), rows: rowsOf({ ...p, start, duration }) }));
    const school = asId(String(exam.tenantId));
    const ids = papers.map((p) => p._id);
    const around = await ExamPaper.find({
      ...LIVE,
      tenantId: school,
      academicYearId: exam.academicYearId,
      examId: { $nin: await inactiveExamIds(school) },
      _id: { $nin: ids },
      ...onDays(after.flatMap((p) => p.rows.map((r) => r.date))),
      classIds: { $in: classes.map((c) => asId(c.id)) },
    }).lean();
    const names = new Map(classes.map((c) => [c.id, c]));
    for (const c of classes) {
      const mine = after.filter((p) => p.classes.includes(c.id)).flatMap((p) => p.rows);
      const taken = around.filter((p) => idsOf(p).includes(c.id)).flatMap(rowsOf);
      const twice = new Set(mine.map((r) => r.date)).size < mine.length;
      const meets = taken.some((t) => mine.some((r) => r.date === t.date && overlaps({ start: r.start, end: r.start + r.duration }, { start: t.start, end: t.start + t.duration })));
      // Only a class that could clash is looked at child by child.
      if (twice || meets) await PaperService.checkClashes(exam, [c.id], names, mine, ids);
    }
  }

  /** These classes get a paper of their own like the one they shared, with what was written for them (the syllabus and its photos). Undone when a step fails. */
  private static async splitOff(school: Types.ObjectId, paper: IExamPaper, classIds: Types.ObjectId[], time: { start: number; duration: number }): Promise<void> {
    const { _id, createdAt: _made, updatedAt: _changed, ...same } = paper;
    const made = await ExamPaper.create({ ...same, classIds, ...time });
    const move = async (from: Types.ObjectId, to: Types.ObjectId) => {
      const theirs = { tenantId: school, paperId: from, classId: { $in: classIds } };
      await ExamChapters.updateMany(theirs, { $set: { paperId: to } });
      await ExamChapterFile.updateMany(theirs, { $set: { paperId: to } });
    };
    try {
      await move(_id, made._id);
      await ExamPaper.updateOne({ _id, tenantId: school }, { $pull: { classIds: { $in: classIds } } });
    } catch (err) {
      await move(made._id, _id);
      await ExamPaper.deleteOne({ _id: made._id, tenantId: school });
      throw err;
    }
  }
}

const invalidClass = () => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "classId", message: "Choose a class of this exam" }]);
