import type { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Notify } from "../../notifications/services/events";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Subject } from "../../subjects/models/Subject";
import { Teacher } from "../../staff/models/Teacher";
import { MAX_PAPERS_PER_CLASS } from "../constants";
import { takersOf } from "../../subjects/services/choices";
import { Enrolment } from "../../students/models/Enrolment";
import { clockToMinutes, overlaps } from "../../timetable/time";
import { Exam, type IExam } from "../models/Exam";
import { ExamMark } from "../models/ExamMark";
import { ExamMarkSheet } from "../models/ExamMarkSheet";
import { ExamPaper, type IExamPaper } from "../models/ExamPaper";
import type { AddPapersInput, UpdatePaperInput } from "../schemas/exams.schemas";
import { PAPER_INACTIVE, PAPER_NOT_FOUND, asId, describePapers, fromDay, toDay, type PaperDto } from "./dto";
import { isInAudience, type Whom } from "./audience";
import { ExamChaptersService } from "./chapters.service";
import { ExamService } from "./exam.service";
import { clock12, shortDay } from "./text";
import { LIVE, inactiveExamIds } from "./live";
import { DAY_PASSED, dayPassed, daysOffBetween } from "./holidays";
import { testsOnPaperDays, type TestOnDay } from "./testsOnDay";
import { samePartsOf, totalOfParts, type PaperPart } from "./paperParts";

type Detail = { path: string; message: string };
const invalid = (details: Detail[]) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", details);

/** One paper to put in an exam, with the times as minutes after midnight. */
interface Row {
  subjectId: string;
  date: string;
  start: number;
  duration: number;
}

/** Where a problem of row `i` is reported: "papers.1.date" when several rows are added, plain "date" when one paper is changed. */
type PathOf = (i: number, field: "date" | "startTime" | "durationMinutes" | "subjectId") => string;

/** What goes in an exam: papers for some classes (the same date and time for all of them), changed or taken away one by one. */
export class PaperService {
  /** The papers of one timetable for the classes at once. All or nothing: everything is checked before the first is saved. */
  static async add(tenantId: string, examId: string, input: AddPapersInput, actorId: string): Promise<{ items: PaperDto[]; testsThatDay: TestOnDay[] }> {
    const exam = await ExamService.find(tenantId, examId);
    const rows: Row[] = input.papers.map((p) => ({ subjectId: p.subjectId, date: p.date, start: clockToMinutes(p.startTime)!, duration: p.durationMinutes }));
    const classNames = await PaperService.checkClassesAndSubjects(tenantId, exam, input.classIds, rows.map((r) => r.subjectId), (i, f) => `papers.${i}.${f}`);
    await PaperService.checkMarkTeachers(tenantId, input.papers.map((p) => p.teacherId), (i) => `papers.${i}.teacherId`);
    await PaperService.checkPaperCount(exam, input.classIds, classNames, input.papers.length);
    PaperService.checkRows(exam, rows, (i, f) => `papers.${i}.${f}`);
    const passed = rows.flatMap((r, i) => (dayPassed(r.date) ? [{ path: `papers.${i}.date`, message: DAY_PASSED }] : []));
    if (passed.length > 0) throw invalid(passed);
    await PaperService.checkSchoolDays(tenantId, rows, input.classIds);
    await PaperService.checkClashes(exam, input.classIds, classNames, rows);
    await PaperService.checkSubjectsOnce(exam, input.classIds, classNames, rows);

    const made = await ExamPaper.insertMany(
      input.papers.map((p, i) => ({
        tenantId: asId(tenantId),
        academicYearId: exam.academicYearId,
        examId: exam._id,
        classIds: input.classIds.map(asId),
        subjectId: asId(p.subjectId),
        date: fromDay(rows[i].date),
        start: rows[i].start,
        duration: rows[i].duration,
        // A paper in lines is out of what they add up to.
        maxMarks: p.parts && p.parts.length > 0 ? totalOfParts(p.parts) : (p.maxMarks ?? null),
        parts: p.parts ?? [],
        topic: p.topic ?? null,
        teacherId: p.teacherId ? asId(p.teacherId) : null,
      }))
    );
    const items = await describePapers(tenantId, made.map((m) => m.toObject()));
    // The parents and the teachers of these classes hear the timetable is out (the classes and the papers, as the page lists them).
    Notify.examTimetable(tenantId, actorId, {
      exam: { id: exam._id.toString(), name: exam.name },
      yearId: exam.academicYearId,
      classes: items[0].classes.map((c) => ({ id: c.id, name: c.name })),
      papers: items.map((p) => ({ subjectName: p.subject.name, date: p.date })),
    });
    const testsThatDay = await testsOnPaperDays(tenantId, actorId, exam, input.classIds, [...new Set(rows.map((r) => r.date))]);
    return { items, testsThatDay };
  }

  /** Changes what is sent of one paper; the same rules hold, and it does not clash with itself. */
  static async update(tenantId: string, examId: string, paperId: string, input: UpdatePaperInput, actorId: string): Promise<PaperDto & { testsThatDay: TestOnDay[] }> {
    const exam = await ExamService.find(tenantId, examId);
    const current = await PaperService.findPaper(tenantId, exam._id, paperId);
    if (current.inactiveAt) throw PAPER_INACTIVE();
    const classIds = input.classIds ?? current.classIds.map((c) => c.toString());
    const row: Row = {
      subjectId: input.subjectId ?? current.subjectId.toString(),
      date: input.date ?? toDay(current.date),
      start: input.startTime ? clockToMinutes(input.startTime)! : current.start,
      duration: input.durationMinutes ?? current.duration,
    };
    // A paper in lines is out of what they add up to: sent lines set it; a different number sent for a paper that has lines is refused.
    const lines = input.parts;
    const lined = (lines ?? current.parts ?? []).length > 0;
    const maxMarks = lines && lines.length > 0 ? totalOfParts(lines) : input.maxMarks;
    if (lines === undefined && lined && input.maxMarks !== undefined && input.maxMarks !== (current.maxMarks ?? null)) {
      throw invalid([{ path: "maxMarks", message: "This paper is out of what its lines add up to: change the lines" }]);
    }
    await PaperService.marksStillFit(tenantId, current, { classIds, subjectId: row.subjectId, date: row.date, maxMarks, parts: lines });
    const classNames = await PaperService.checkClassesAndSubjects(tenantId, exam, classIds, [row.subjectId], (_i, f) => f);
    await PaperService.checkMarkTeachers(tenantId, [input.teacherId], () => "teacherId");
    PaperService.checkRows(exam, [row], (_i, f) => f);
    // A paper that stays on its day may stay there though the day has passed or was declared off since: only a move to a day, and a class
    // that is added to it, are checked.
    if (row.date !== toDay(current.date)) {
      if (dayPassed(row.date)) throw invalid([{ path: "date", message: DAY_PASSED }]);
      await PaperService.checkSchoolDays(tenantId, [row], classIds);
    } else {
      const had = new Set(current.classIds.map((c) => c.toString()));
      await PaperService.checkSchoolDays(tenantId, [row], classIds.filter((c) => !had.has(c)));
    }
    await PaperService.checkClashes(exam, classIds, classNames, [row], current._id);
    await PaperService.checkSubjectsOnce(exam, classIds, classNames, [row], current._id);

    const set: Record<string, unknown> = { classIds: classIds.map(asId), subjectId: asId(row.subjectId), date: fromDay(row.date), start: row.start, duration: row.duration };
    if (maxMarks !== undefined) set.maxMarks = maxMarks;
    if (lines !== undefined) set.parts = lines;
    if (input.topic !== undefined) set.topic = input.topic;
    if (input.teacherId !== undefined) set.teacherId = input.teacherId ? asId(input.teacherId) : null;
    const updated = await ExamPaper.findOneAndUpdate({ _id: current._id, tenantId: asId(tenantId), examId: exam._id }, { $set: set }, { new: true }).lean();
    if (!updated) throw PAPER_NOT_FOUND();
    const dto = (await describePapers(tenantId, [updated]))[0];

    // Whoever the paper is (still) for hears what it is now; the classes taken off it hear it is taken off. Saving the same again tells nobody.
    const same = (a: unknown, b: unknown) => String(a ?? "") === String(b ?? "");
    const wasClasses = current.classIds.map((c) => c.toString());
    // What was written for the old subject, or for a class that is off the paper now, goes (no marks hold the paper here: `marksStillFit`).
    await PaperService.dropWhatBelonged(tenantId, current._id, !same(current.subjectId, updated.subjectId), wasClasses.filter((c) => !classIds.includes(c)));
    const differs =
      !same(current.subjectId, updated.subjectId) ||
      toDay(current.date) !== toDay(updated.date) ||
      current.start !== updated.start ||
      current.duration !== updated.duration ||
      !same(current.topic, updated.topic) ||
      !same(current.maxMarks, updated.maxMarks) ||
      !samePartsOf(current.parts, updated.parts) ||
      wasClasses.slice().sort().join() !== classIds.slice().sort().join();
    if (differs) {
      const taken = wasClasses.filter((c) => !classIds.includes(c));
      Notify.examPaperChanged(tenantId, actorId, {
        exam: { id: exam._id.toString(), name: exam.name },
        yearId: exam.academicYearId,
        subjectName: dto.subject.name,
        when: `${shortDay(dto.date)}, ${clock12(updated.start)} to ${clock12(updated.start + updated.duration)}`,
        day: dto.date,
        now: dto.classes.map((c) => ({ id: c.id, name: c.name })),
        taken: await PaperService.namedClasses(tenantId, taken),
      });
    }
    // A paper moved to another day, or given to more classes: the class tests it lands on now.
    const moved = row.date !== toDay(current.date);
    const reached = moved ? classIds : classIds.filter((c) => !wasClasses.includes(c));
    return { ...dto, testsThatDay: await testsOnPaperDays(tenantId, actorId, exam, reached, [row.date]) };
  }

  /** Marks entered for a paper hold it steady: its subject and the classes that have marks stay, it is not moved to a day that has not come, and it stays out of enough marks. */
  private static async marksStillFit(tenantId: string, current: IExamPaper, next: { classIds: string[]; subjectId: string; date: string; maxMarks: number | null | undefined; parts?: PaperPart[] }): Promise<void> {
    const entered = await ExamMark.find({ tenantId: asId(tenantId), paperId: current._id }).select("classId marks outOf").lean();
    if (entered.length === 0) return;
    const held = (what: string) => ApiError.conflict(`Marks are entered for this paper: ${what}`, "PAPER_HAS_MARKS");
    if (next.subjectId !== current.subjectId.toString()) throw held("its subject cannot change");
    // The lines marks were entered on stay (2026-12-23): changing them would move marks already given.
    if (next.parts !== undefined && !samePartsOf(current.parts, next.parts)) throw held("its lines cannot change");
    const kept = new Set(next.classIds);
    if (entered.some((m) => !kept.has(m.classId.toString()))) throw held("a class that has marks cannot be taken off it");
    if (next.date !== toDay(current.date) && next.date > todayInIndia()) throw held("it cannot be moved to a day that has not come");
    // A sheet whose teacher wrote their own out-of (2026-12-04) is not held to the paper's.
    const top = entered.reduce((best, m) => (!m.outOf && m.marks !== null && m.marks > best ? m.marks : best), -1);
    if (next.maxMarks === null && top >= 0) throw held("it must stay out of some marks");
    if (typeof next.maxMarks === "number" && top > next.maxMarks) throw ApiError.conflict(`Marks up to ${top} are entered: the paper cannot be out of less than ${top}`, "MARKS_ABOVE_MAX");
  }

  /**
   * A paper's chapters, their photos and its marks sheets belong to its subject and its classes: all of them go when the subject changed, those of
   * the classes taken off go otherwise. (A paper made inactive drops nothing: `setActive`.)
   */
  private static async dropWhatBelonged(tenantId: string, paperId: Types.ObjectId, subjectChanged: boolean, takenOff: string[]): Promise<void> {
    const classes = subjectChanged ? undefined : takenOff.map(asId);
    if (classes && classes.length === 0) return;
    await ExamChaptersService.dropOf(tenantId, paperId, classes);
    await ExamMarkSheet.deleteMany({ tenantId: asId(tenantId), paperId, ...(classes ? { classId: { $in: classes } } : {}) });
  }

  /** These classes with their names, in the school's order. */
  private static async namedClasses(tenantId: string, ids: string[]): Promise<{ id: string; name: string }[]> {
    if (ids.length === 0) return [];
    const classes = await SchoolClass.find({ tenantId: asId(tenantId), _id: { $in: ids.map(asId) } }).select("name order").sort({ order: 1 }).lean();
    return classes.map((c) => ({ id: c._id.toString(), name: c.name }));
  }

  /**
   * A paper is never deleted (the owner, 2026-12-17: "exam delete nahi, inactive karo, galti se ho to active kar sakun; marks aur date bachne chahiye"):
   * it is made inactive, with its marks, chapters, photos and sheet untouched, and brought back the same way. Inactive, it is in no list, result or card
   * and holds no day or subject, so it comes back only while it still fits (its day in the exam, its classes in it, its subject on, no clash). The same
   * state twice is not an error and tells nobody twice.
   */
  static async setActive(tenantId: string, examId: string, paperId: string, active: boolean, actorId: string): Promise<PaperDto> {
    const exam = await ExamService.find(tenantId, examId);
    const current = await PaperService.findPaper(tenantId, exam._id, paperId);
    const already = async () => (await describePapers(tenantId, [current]))[0];
    if (!current.inactiveAt === active) return already();
    if (active) await PaperService.mayComeBack(tenantId, exam, current);
    const done = await ExamPaper.findOneAndUpdate(
      { _id: current._id, tenantId: asId(tenantId), examId: exam._id, inactiveAt: active ? { $ne: null } : null },
      { $set: { inactiveAt: active ? null : new Date() } },
      { new: true }
    ).lean();
    // Someone else did it a moment ago.
    if (!done) return already();
    const dto = (await describePapers(tenantId, [done]))[0];
    const facts = { exam: { id: exam._id.toString(), name: exam.name }, yearId: exam.academicYearId, subjectName: dto.subject.name, day: dto.date };
    const classes = dto.classes.map((c) => ({ id: c.id, name: c.name }));
    if (active) Notify.examPaperChanged(tenantId, actorId, { ...facts, when: `${shortDay(dto.date)}, ${clock12(done.start)} to ${clock12(done.start + done.duration)}`, now: classes, taken: [] });
    else Notify.examPaperRemoved(tenantId, actorId, { ...facts, classes });
    return dto;
  }

  /** What stops a paper from coming back: the same rules as setting it, said as why this one cannot come back. */
  private static async mayComeBack(tenantId: string, exam: IExam, paper: IExamPaper): Promise<void> {
    const classIds = paper.classIds.map((c) => c.toString());
    const row: Row = { subjectId: paper.subjectId.toString(), date: toDay(paper.date), start: paper.start, duration: paper.duration };
    try {
      const classNames = await PaperService.checkClassesAndSubjects(tenantId, exam, classIds, [row.subjectId], (_i, f) => f);
      PaperService.checkRows(exam, [row], (_i, f) => f);
      // A day that has passed, or was declared off since, does not stop it: it comes back to the day it had (as a change that keeps its day).
      await PaperService.checkClashes(exam, classIds, classNames, [row], paper._id);
      await PaperService.checkSubjectsOnce(exam, classIds, classNames, [row], paper._id);
    } catch (err) {
      if (!(err instanceof ApiError) || err.code !== "VALIDATION_ERROR") throw err;
      const problems = err.details as Detail[];
      const subject = await Subject.findOne({ tenantId: asId(tenantId), _id: paper.subjectId }).select("name").lean();
      const why = problems.some((p) => p.path === "subjectId") ? "its subject is not in use any more" : (problems[0]?.message ?? "it does not fit the exam any more");
      throw ApiError.conflict(`${subject?.name ?? "This paper"} cannot be brought back: ${why}`, "PAPER_CANNOT_RESTORE");
    }
  }

  private static async findPaper(tenantId: string, examId: Types.ObjectId, paperId: string): Promise<IExamPaper> {
    const paper = await ExamPaper.findOne({ _id: paperId, tenantId: asId(tenantId), examId }).lean();
    if (!paper) throw PAPER_NOT_FOUND();
    return paper;
  }

  /**
   * The classes and subjects are this school's (a subject it still teaches), and the classes are ones the exam is for (2026-11-26: the whole school,
   * its departments or its classes). Returns each class's name, for the messages.
   */
  private static async checkClassesAndSubjects(tenantId: string, exam: Whom, classIds: string[], subjectIds: string[], pathOf: PathOf): Promise<Map<string, { name: string; order: number }>> {
    const school = asId(tenantId);
    const subjects = [...new Set(subjectIds)];
    const [classes, found] = await Promise.all([
      SchoolClass.find({ tenantId: school, _id: { $in: classIds.map(asId) } }).select("name order departmentId").lean(),
      Subject.find({ tenantId: school, _id: { $in: subjects.map(asId) }, isActive: true }).select("_id").lean(),
    ]);
    const problems: Detail[] = [];
    const outside = [...classes].sort((a, b) => a.order - b.order).find((c) => !isInAudience(exam, c));
    if (classes.length !== classIds.length) problems.push({ path: "classIds", message: "Choose classes of this school" });
    else if (outside) problems.push({ path: "classIds", message: `${outside.name} is not in this exam` });
    const known = new Set(found.map((s) => s._id.toString()));
    subjectIds.forEach((id, i) => {
      if (!known.has(id)) problems.push({ path: pathOf(i, "subjectId"), message: "Choose a subject of this school" });
    });
    if (problems.length > 0) throw invalid(problems);
    return new Map(classes.map((c) => [c._id.toString(), { name: c.name, order: c.order }]));
  }

  /** The teacher set on a paper is one of the school's, still teaching (left out or null: none). */
  private static async checkMarkTeachers(tenantId: string, teacherIds: (string | null | undefined)[], pathOf: (i: number) => string): Promise<void> {
    const wanted = [...new Set(teacherIds.filter((t): t is string => !!t))];
    if (wanted.length === 0) return;
    const found = await Teacher.find({ tenantId: asId(tenantId), _id: { $in: wanted.map(asId) }, isActive: true }).select("_id").lean();
    const known = new Set(found.map((t) => t._id.toString()));
    const problems = teacherIds.flatMap((t, i): Detail[] => (t && !known.has(t) ? [{ path: pathOf(i), message: "Choose a teacher of this school who is still teaching" }] : []));
    if (problems.length > 0) throw invalid(problems);
  }

  /** A class has up to `MAX_PAPERS_PER_CLASS` papers in an exam: its subjects, and an oral or a practical besides. */
  private static async checkPaperCount(exam: IExam, classIds: string[], classNames: Map<string, { name: string }>, adding: number): Promise<void> {
    for (const classId of classIds) {
      const have = await ExamPaper.countDocuments({ ...LIVE, tenantId: exam.tenantId, examId: exam._id, classIds: asId(classId) });
      if (have + adding > MAX_PAPERS_PER_CLASS) {
        throw invalid([{ path: "papers", message: `${classNames.get(classId)?.name ?? "A class"} can have up to ${MAX_PAPERS_PER_CLASS} papers in an exam` }]);
      }
    }
  }

  /** Each paper is on a day of the exam, ends by midnight, and fits the school hours of a full exam. */
  private static checkRows(exam: IExam, rows: Row[], pathOf: PathOf): void {
    const first = toDay(exam.startDate);
    const last = toDay(exam.endDate);
    const problems: Detail[] = [];
    rows.forEach((row, i) => {
      if (row.date < first || row.date > last) {
        const days = first === last ? `${shortDay(first)}, the day of this exam` : `a day from ${shortDay(first)} to ${shortDay(last)}, the days of this exam`;
        problems.push({ path: pathOf(i, "date"), message: `Choose ${days}` });
      }
      const end = row.start + row.duration;
      if (end > 1440) problems.push({ path: pathOf(i, "durationMinutes"), message: "The paper must end by midnight" });
      else if (exam.schoolStart !== null && exam.schoolEnd !== null) {
        const message = `The paper must fall inside school time, ${clock12(exam.schoolStart)} to ${clock12(exam.schoolEnd)}`;
        if (row.start < exam.schoolStart) problems.push({ path: pathOf(i, "startTime"), message });
        else if (end > exam.schoolEnd) problems.push({ path: pathOf(i, "durationMinutes"), message });
      }
    });
    if (problems.length > 0) throw invalid(problems);
  }

  /**
   * Nothing is set on a day one of the classes has off: a Sunday, a holiday (2026-12-09, the owner), a special day without classes or its
   * weekly off (2026-12-13), as a class test is not (`daysOffBetween`).
   */
  private static async checkSchoolDays(tenantId: string, rows: Row[], classIds: string[]): Promise<void> {
    if (classIds.length === 0) return;
    const days = rows.map((r) => r.date).sort();
    const off = await daysOffBetween(tenantId, days[0], days[days.length - 1]);
    for (const row of rows) {
      for (const classId of classIds) {
        const why = off(row.date, classId);
        if (why) throw ApiError.conflict(`${why.message}: choose another day`, `PAPER_ON_${why.kind.toUpperCase()}`);
      }
    }
  }

  /**
   * A class writes a subject once in an exam (2026-12-09, the owner): not twice among these rows, and not when one of its papers already has it.
   * Only this exam is looked at (another exam may have the subject again).
   */
  private static async checkSubjectsOnce(exam: IExam, classIds: string[], classNames: Map<string, { name: string; order: number }>, rows: Row[], ignore?: Types.ObjectId): Promise<void> {
    const school = asId(String(exam.tenantId));
    const twice = rows.find((r, i) => rows.findIndex((x) => x.subjectId === r.subjectId) !== i);
    const existing = await ExamPaper.find({
      ...LIVE,
      tenantId: school,
      examId: exam._id,
      classIds: { $in: classIds.map(asId) },
      subjectId: { $in: rows.map((r) => asId(r.subjectId)) },
      ...(ignore ? { _id: { $ne: ignore } } : {}),
    }).lean();
    const subjectId = twice?.subjectId ?? existing[0]?.subjectId.toString();
    if (!subjectId) return;
    const subject = await Subject.findOne({ tenantId: school, _id: asId(subjectId) }).select("name").lean();
    const wanted = new Set(classIds);
    const className = twice
      ? null
      : existing[0].classIds
          .map((c) => c.toString())
          .filter((c) => wanted.has(c))
          .map((c) => classNames.get(c)!)
          .sort((x, y) => x.order - y.order)[0]?.name;
    throw ApiError.conflict(
      twice ? `${subject?.name ?? "A subject"} is in this list twice: a subject has one paper in an exam` : `${className ?? "A class"} already has ${subject?.name ?? "this subject"} in ${exam.name}: a subject has one paper in an exam`,
      "PAPER_SUBJECT_TWICE"
    );
  }

  /**
   * Whether papers of two subjects at one time would seat a child twice. Two subjects nobody takes together (Physics and Biology, chosen
   * between or studied by different sections: `subjects/services/choices.ts`) may be written at once. A class with no child yet, and the same
   * subject twice, always clash.
   */
  private static async seatsTwice(school: Types.ObjectId, yearId: Types.ObjectId, classIds: string[]) {
    const seats = await Enrolment.find({ tenantId: school, academicYearId: yearId, classId: { $in: classIds.map(asId) }, status: "active" }).select("studentId classId").lean();
    const takers = await takersOf(school, yearId, seats.map((s) => s.studentId));
    /** The first of `among` where a child takes both: the class, and whether a choice not made yet is why. Null: nobody sits twice. */
    return (among: string[], a: string, b: string): { classId: string; undecided: boolean } | null => {
      for (const classId of among) {
        const children = seats.filter((s) => s.classId.toString() === classId).map((s) => s.studentId.toString());
        const both = children.filter((id) => takers.takes(id, a) && takers.takes(id, b));
        if (a !== b && children.length > 0 && both.length === 0) continue;
        return { classId, undecided: both.some((id) => takers.undecided(id, a) && takers.undecided(id, b)) };
      }
      return null;
    };
  }

  /** A child is never in two papers that overlap on one day: not among these rows, and not against any paper of the year (this exam's or another's). */
  private static async checkClashes(exam: IExam, classIds: string[], classNames: Map<string, { name: string; order: number }>, rows: Row[], ignore?: Types.ObjectId): Promise<void> {
    const school = asId(String(exam.tenantId));
    const twice = await PaperService.seatsTwice(school, exam.academicYearId, classIds);
    const hint = (undecided: boolean) => (undecided ? ". Say who takes which in Student subjects first" : "");
    const span = (r: Row) => ({ start: r.start, end: r.start + r.duration });
    const ordered = [...classIds].sort((x, y) => (classNames.get(x)?.order ?? 0) - (classNames.get(y)?.order ?? 0));
    for (let a = 0; a < rows.length; a++) {
      for (let b = a + 1; b < rows.length; b++) {
        if (rows[a].date !== rows[b].date || !overlaps(span(rows[a]), span(rows[b]))) continue;
        const clash = twice(ordered, rows[a].subjectId, rows[b].subjectId);
        if (clash) throw ApiError.conflict(`Two papers in this list overlap on ${shortDay(rows[a].date)}: change one of the times${hint(clash.undecided)}`, "PAPER_CLASH");
      }
    }
    const existing = await ExamPaper.find({
      ...LIVE,
      tenantId: school,
      examId: { $nin: await inactiveExamIds(school) },
      academicYearId: exam.academicYearId,
      date: { $in: [...new Set(rows.map((r) => r.date))].map(fromDay) },
      classIds: { $in: classIds.map(asId) },
      ...(ignore ? { _id: { $ne: ignore } } : {}),
    }).lean();
    for (const found of existing) {
      const had = new Set(found.classIds.map((c) => c.toString()));
      const shared = ordered.filter((c) => had.has(c));
      for (const row of rows) {
        if (row.date !== toDay(found.date) || !overlaps(span(row), { start: found.start, end: found.start + found.duration })) continue;
        const clash = twice(shared, row.subjectId, found.subjectId.toString());
        if (!clash) continue;
        const [subject, other] = await Promise.all([Subject.findOne({ tenantId: school, _id: found.subjectId }).select("name").lean(), Exam.findOne({ tenantId: school, _id: found.examId }).select("name").lean()]);
        throw ApiError.conflict(
          `${classNames.get(clash.classId)?.name ?? "A class"} already has ${subject?.name ?? "a paper"} from ${clock12(found.start)} to ${clock12(found.start + found.duration)} on ${shortDay(toDay(found.date))} (${other?.name ?? "another exam"})${hint(clash.undecided)}`,
          "PAPER_CLASH"
        );
      }
    }
  }
}
