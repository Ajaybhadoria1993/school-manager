import type { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { isDuplicateKey } from "../../academics/services/shared";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Notify } from "../../notifications/services/events";
import { clockToMinutes } from "../../timetable/time";
import { EXAM_TYPE_INFO, type ExamType } from "../constants";
import { Exam, type IExam } from "../models/Exam";
import { ExamMark } from "../models/ExamMark";
import { ExamPaper } from "../models/ExamPaper";
import { ExamRoom } from "../models/ExamRoom";
import type { CreateExamInput, ListExamsQuery, UpdateExamInput } from "../schemas/exams.schemas";
import { EXAM_NOT_FOUND, asId, countPapers, describePapers, factsOf, fromDay, timesOf, toDay, toExamDto, type ExamDetailDto, type ExamDto } from "./dto";
import { datedParts } from "./paperParts";
import { EXAM_OVER, heldPapers, locksOf, type ExamLocks } from "./held";
import { LIVE, refuseClosedYear } from "./live";
import { audienceOf, cleanWhom, isInAudience, schoolLayout, type SchoolLayout, type Whom } from "./audience";
import { eachDay } from "../../attendance/services/schoolDays";
import { DAY_PASSED, dayOffNames, dayPassed, daysOffBetween } from "./holidays";
import { sortExams } from "./status";
import { dayWithYear, shortDay } from "./text";

type Detail = { path: string; message: string };
const invalid = (details: Detail[]) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", details);
const nameKeyOf = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const EXISTS = (name: string) => ApiError.conflict(`There is already an exam called ${name} this year`, "EXAM_EXISTS");

/** What an exam is, with the hours as minutes after midnight (null: the school day is not changed). */
interface Shape {
  type: ExamType;
  startDate: string;
  endDate: string;
  schoolStart: number | null;
  schoolEnd: number | null;
}

/** The rules of the hours the school keeps during a full exam: both or neither, end after start, and not for a test. */
function hoursProblems(shape: Shape): Detail[] {
  const { schoolStart, schoolEnd } = shape;
  if (!EXAM_TYPE_INFO[shape.type].full) {
    return schoolStart !== null || schoolEnd !== null ? [{ path: "schoolStart", message: "School hours are for a full exam, not for a test" }] : [];
  }
  if ((schoolStart === null) !== (schoolEnd === null)) return [{ path: "schoolEnd", message: "Give the time the school starts and the time it ends" }];
  if (schoolStart !== null && schoolEnd !== null && schoolEnd <= schoolStart) return [{ path: "schoolEnd", message: "School must end after it starts" }];
  return [];
}

const minutesOrNull = (clock: string | null | undefined): number | null => (clock ? clockToMinutes(clock) : null);

/** Exams and tests of the school's active year (Test & Exam, Manage school). What each class writes is `PaperService`. */
export class ExamService {
  static async find(tenantId: string, id: string) {
    const exam = await Exam.findOne({ _id: id, tenantId: asId(tenantId) }).lean();
    if (!exam) throw EXAM_NOT_FOUND();
    return exam;
  }

  /** Whether some of its papers are over, and whether the whole exam is (held.ts). */
  static async locks(exam: IExam): Promise<ExamLocks> {
    const papers = await ExamPaper.find({ ...LIVE, tenantId: exam.tenantId, examId: exam._id }).select("date classIds").lean();
    return locksOf(exam, papers, await heldPapers(exam.tenantId, papers));
  }

  /** This year's exams (or those of a past year being looked at): the one that is on first, then the next ones, then the ones that are over. */
  static async list(tenantId: string, query: ListExamsQuery): Promise<{ items: ExamDto[]; inactive: number }> {
    const yearId = await AcademicYearService.shownYearId(tenantId);
    if (!yearId) return { items: [], inactive: 0 };
    const school = asId(tenantId);
    const [exams, papers, layout] = await Promise.all([
      Exam.find({ tenantId: school, academicYearId: yearId }).lean(),
      ExamPaper.find({ ...LIVE, tenantId: school, academicYearId: yearId }).select("examId classIds date").lean(),
      schoolLayout(tenantId),
    ]);
    const counts = countPapers(papers);
    const today = todayInIndia();
    const over = await heldPapers(school, papers);
    const all = exams.map((e) => toExamDto(e, counts.get(e._id.toString()), today, audienceOf(e, layout), locksOf(e, papers.filter((p) => p.examId.equals(e._id)), over)));
    const wanted = query.status;
    const items = all.filter((e) => (wanted === "inactive" ? !e.active : e.active && (!wanted || e.status === wanted)));
    return { items: sortExams(items), inactive: all.filter((e) => !e.active).length };
  }

  static async get(tenantId: string, id: string): Promise<ExamDetailDto> {
    const exam = await ExamService.find(tenantId, id);
    const [every, layout] = await Promise.all([ExamPaper.find({ tenantId: asId(tenantId), examId: exam._id }).lean(), schoolLayout(tenantId)]);
    // The papers taken off are listed apart, to be brought back; every count and day below is of the papers that stand.
    const papers = every.filter((p) => !p.inactiveAt);
    const [described, inactivePapers] = await Promise.all([describePapers(tenantId, papers), describePapers(tenantId, every.filter((p) => p.inactiveAt))]);
    // A day declared off after a paper was set does not undo it: the paper says so, and the school moves it.
    const holidays = await dayOffNames(tenantId, described);
    // The days of the exam without school (the Sundays the page knows itself): it does not offer them, and the server refuses a paper on one.
    // `classHolidays` are those only some of the exam's classes have (their weekly off, a special day of theirs).
    const range = eachDay(toDay(exam.startDate), toDay(exam.endDate));
    const off = await daysOffBetween(tenantId, toDay(exam.startDate), toDay(exam.endDate));
    const classesOfExam = audienceOf(exam, layout).classes;
    const open = range.filter((day) => off(day)?.kind !== "sunday");
    const dayHolidays = open.flatMap((date) => (off(date) ? [{ date, name: off(date)!.name }] : []));
    const classHolidays = open.filter((date) => !off(date)).flatMap((date) => classesOfExam.flatMap((c) => (off(date, c.id) ? [{ classId: c.id, date, name: off(date, c.id)!.name }] : [])));
    const marked = await ExamMark.aggregate<{ n: number }>([{ $match: { tenantId: asId(tenantId), examId: exam._id, paperId: { $in: papers.map((p) => p._id) } } }, { $group: { _id: "$studentId" } }, { $count: "n" }]);
    return {
      markedStudents: marked[0]?.n ?? 0,
      ...toExamDto(exam, countPapers(papers).get(exam._id.toString()), todayInIndia(), audienceOf(exam, layout), locksOf(exam, papers, new Set(described.filter((p) => p.closed).map((p) => p.id)))),
      timing: exam.timing ? timesOf(exam.timing) : null,
      classTimings: (exam.classTimings ?? []).map((t) => ({ classId: t.classId.toString(), ...timesOf(t) })),
      papers: described.map((p, i) => ({ ...p, holiday: holidays[i] })),
      inactivePapers,
      holidays: dayHolidays,
      classHolidays,
    };
  }

  static async create(tenantId: string, input: CreateExamInput, actorId: string): Promise<ExamDto> {
    const [year, layout] = await Promise.all([ExamService.activeYear(tenantId), schoolLayout(tenantId)]);
    const shape: Shape = {
      type: input.type,
      startDate: input.startDate,
      endDate: input.endDate ?? input.startDate,
      schoolStart: minutesOrNull(input.schoolStart),
      schoolEnd: minutesOrNull(input.schoolEnd),
    };
    const problems = [...ExamService.typeAllowed(shape.type), ...hoursProblems(shape), ...ExamService.insideYear(year, shape)];
    if (problems.length === 0) problems.push(...(await ExamService.onSchoolDays(tenantId, shape)));
    if (problems.length > 0) throw invalid(problems);
    const whom = cleanWhom({ scope: input.scope, departmentIds: input.departmentIds, classIds: input.classIds }, layout, null);
    // A name that is taken is said first (the same exam saved twice is that, not a clash with itself).
    const named = await Exam.findOne({ tenantId: asId(tenantId), academicYearId: year.id, nameKey: nameKeyOf(input.name) }).select("inactiveAt").lean();
    if (named) throw named.inactiveAt ? ApiError.conflict(`There is an inactive exam called ${input.name}. Make it active, or give another name`, "EXAM_EXISTS") : EXISTS(input.name);
    await ExamService.noClash(tenantId, year.id, shape, whom, layout, null);
    try {
      const made = await Exam.create({
        tenantId: asId(tenantId),
        academicYearId: year.id,
        name: input.name,
        nameKey: nameKeyOf(input.name),
        type: input.type,
        startDate: fromDay(shape.startDate),
        endDate: fromDay(shape.endDate),
        schoolStart: shape.schoolStart,
        schoolEnd: shape.schoolEnd,
        ...whom,
        note: input.note ?? null,
        reportBefore: input.reportBefore ?? null,
        counts: input.counts ?? 100,
      });
      const dto = toExamDto(made.toObject(), undefined, todayInIndia(), audienceOf(made.toObject(), layout));
      Notify.examScheduled(tenantId, actorId, factsOf(dto));
      return dto;
    } catch (err) {
      if (isDuplicateKey(err)) throw EXISTS(input.name);
      throw err;
    }
  }

  /** Changes what is sent. The exam cannot be shortened, or its school hours narrowed, past a paper that is already in it. */
  static async update(tenantId: string, id: string, input: UpdateExamInput, actorId: string): Promise<ExamDto> {
    const current = await ExamService.find(tenantId, id);
    await refuseClosedYear(tenantId, current.academicYearId);
    const type = input.type ?? current.type;
    const mentionsHours = input.schoolStart !== undefined || input.schoolEnd !== undefined;
    // A full exam turned into a test keeps no school hours (a day that goes on as usual) unless the change says so itself.
    const keepsHours = EXAM_TYPE_INFO[type].full || mentionsHours;
    const shape: Shape = {
      type,
      startDate: input.startDate ?? toDay(current.startDate),
      endDate: input.endDate ?? (input.startDate && input.startDate > toDay(current.endDate) ? input.startDate : toDay(current.endDate)),
      schoolStart: !keepsHours ? null : input.schoolStart !== undefined ? minutesOrNull(input.schoolStart) : current.schoolStart,
      schoolEnd: !keepsHours ? null : input.schoolEnd !== undefined ? minutesOrNull(input.schoolEnd) : current.schoolEnd,
    };
    const problems = [
      ...ExamService.typeAllowed(shape.type, current.type),
      ...(shape.endDate < shape.startDate ? [{ path: "endDate", message: "The last day cannot be before the first day" }] : []),
      ...hoursProblems(shape),
    ];
    const [year, layout] = await Promise.all([AcademicYear.findOne({ _id: current.academicYearId, tenantId: asId(tenantId) }).select("startDate endDate").lean(), schoolLayout(tenantId)]);
    if (year) problems.push(...ExamService.insideYear({ start: toDay(year.startDate), end: toDay(year.endDate) }, shape));
    if (problems.length === 0) problems.push(...(await ExamService.onSchoolDays(tenantId, shape, { startDate: toDay(current.startDate), endDate: toDay(current.endDate) })));
    if (problems.length > 0) throw invalid(problems);
    await ExamService.papersStillFit(tenantId, current._id, shape);
    // Whom it is for: a change sends the scope with its list (the list alone keeps the scope). A class that has papers stays in it.
    const mentionsWhom = input.scope !== undefined || input.departmentIds !== undefined || input.classIds !== undefined;
    const whom = mentionsWhom
      ? cleanWhom(
          {
            scope: input.scope ?? current.scope ?? "school",
            departmentIds: input.departmentIds ?? (current.departmentIds ?? []).map(String),
            classIds: input.classIds ?? (current.classIds ?? []).map(String),
          },
          layout,
          current
        )
      : null;
    if (whom) {
      await ExamService.papersStayInside(tenantId, current._id, whom, layout);
      await ExamService.roomsStayInside(tenantId, current._id, whom, layout);
    }
    // Asked only when the days or the classes really change (the form sends them every time): two exams that already share them can still be
    // renamed, and moved apart.
    const classesOf = (w: Whom) => audienceOf(w, layout).classes.map((c) => c.id).join();
    const moved = shape.startDate !== toDay(current.startDate) || shape.endDate !== toDay(current.endDate);
    if (moved || (whom && classesOf(whom) !== classesOf(current))) await ExamService.noClash(tenantId, current.academicYearId, shape, whom ?? current, layout, current._id);

    const set: Record<string, unknown> = {
      type,
      startDate: fromDay(shape.startDate),
      endDate: fromDay(shape.endDate),
      schoolStart: shape.schoolStart,
      schoolEnd: shape.schoolEnd,
      ...(whom ?? {}),
    };
    if (input.name !== undefined) {
      set.name = input.name;
      set.nameKey = nameKeyOf(input.name);
    }
    if (input.note !== undefined) set.note = input.note;
    if (input.reportBefore !== undefined) set.reportBefore = input.reportBefore;
    if (input.counts !== undefined) set.counts = input.counts;
    try {
      const updated = await Exam.findOneAndUpdate({ _id: id, tenantId: asId(tenantId) }, { $set: set }, { new: true }).lean();
      if (!updated) throw EXAM_NOT_FOUND();
      const papers = await ExamPaper.find({ ...LIVE, tenantId: asId(tenantId), examId: updated._id }).select("examId classIds").lean();
      const dto = toExamDto(updated, countPapers(papers).get(updated._id.toString()), todayInIndia(), audienceOf(updated, layout));
      // Everyone hears what the exam is now, but only when its name, kind, days, school hours or time to come really changed (a note, or the same save again, tells nobody).
      const differs =
        updated.name !== current.name ||
        updated.type !== current.type ||
        toDay(updated.startDate) !== toDay(current.startDate) ||
        toDay(updated.endDate) !== toDay(current.endDate) ||
        updated.schoolStart !== current.schoolStart ||
        updated.schoolEnd !== current.schoolEnd ||
        (updated.reportBefore ?? null) !== (current.reportBefore ?? null);
      if (differs) Notify.examChanged(tenantId, actorId, factsOf(dto));
      return dto;
    } catch (err) {
      if (isDuplicateKey(err)) throw EXISTS(input.name ?? current.name);
      throw err;
    }
  }

  /**
   * Makes an exam inactive, or active again. Nothing of it is removed: papers, marks, rooms and duties stay. Inactive, its classes are free on
   * its days, so it comes back only if no other exam has taken them. Everyone hears that it is off, or on again; the same state twice tells nobody.
   * Once a paper of it is over it stays (held.ts); and one that was off on its days is not put among the exams that were written, unless it has marks.
   */
  static async setActive(tenantId: string, id: string, active: boolean, actorId: string): Promise<ExamDetailDto> {
    const school = asId(tenantId);
    const exam = await ExamService.find(tenantId, id);
    await refuseClosedYear(tenantId, exam.academicYearId);
    if (!exam.inactiveAt !== active) {
      if ((await ExamService.locks(exam)).held && !(active && (await ExamMark.exists({ tenantId: school, examId: exam._id })))) throw EXAM_OVER();
      if (active) {
        const shape: Shape = { type: exam.type, startDate: toDay(exam.startDate), endDate: toDay(exam.endDate), schoolStart: exam.schoolStart, schoolEnd: exam.schoolEnd };
        await ExamService.noClash(tenantId, exam.academicYearId, shape, exam, await schoolLayout(tenantId), exam._id, "Make that one inactive first.");
      }
      await Exam.updateOne({ _id: exam._id, tenantId: school }, { $set: { inactiveAt: active ? null : new Date() } });
      const facts = factsOf(toExamDto(exam, undefined, todayInIndia()));
      if (active) Notify.examScheduled(tenantId, actorId, facts);
      else Notify.examRemoved(tenantId, actorId, facts);
    }
    return ExamService.get(tenantId, id);
  }

  private static async activeYear(tenantId: string) {
    const id = await AcademicYearService.activeYearId(tenantId);
    const year = id ? await AcademicYear.findOne({ _id: id, tenantId: asId(tenantId) }).select("startDate endDate").lean() : null;
    if (!year) throw ApiError.conflict("Set up the school's academic year first", "NO_ACADEMIC_YEAR");
    return { id: year._id, start: toDay(year.startDate), end: toDay(year.endDate) };
  }

  /** A class test is its teacher's (2026-12-13): no new exam is of that kind; one made before keeps it. */
  private static typeAllowed(type: string, was?: string): Detail[] {
    return type === "class_test" && was !== "class_test" ? [{ path: "type", message: "Teachers add class tests under Class tests: choose another kind" }] : [];
  }

  /**
   * An exam does not start or end on a day that has passed or on a day the whole school has off: a Sunday, a holiday, a special day without
   * classes, the weekly off (those in between only have no paper). Only a day that is
   * being set is checked, so a running exam, or one whose day was declared a holiday afterwards, can still be renamed and moved.
   */
  private static async onSchoolDays(tenantId: string, shape: Shape, was?: { startDate: string; endDate: string }): Promise<Detail[]> {
    const set = (["startDate", "endDate"] as const).filter((path) => shape[path] !== was?.[path]);
    if (set.length === 0) return [];
    const days = set.map((path) => shape[path]).sort();
    const off = await daysOffBetween(tenantId, days[0], days[days.length - 1]);
    return set.flatMap((path) => {
      if (dayPassed(shape[path])) return [{ path, message: DAY_PASSED }];
      const why = off(shape[path]);
      return why ? [{ path, message: `${why.message}: choose another day` }] : [];
    });
  }

  /** The exam falls inside the academic year, whose days are named in the message. */
  private static insideYear(year: { start: string; end: string }, shape: Shape): Detail[] {
    const where = `(${dayWithYear(year.start)} to ${dayWithYear(year.end)})`;
    const message = `The exam must fall inside the academic year ${where}`;
    if (shape.startDate < year.start || shape.startDate > year.end) return [{ path: "startDate", message }];
    if (shape.endDate > year.end) return [{ path: "endDate", message }];
    return [];
  }

  /**
   * One exam at a time for a class (2026-12-04, the user: "half yearly liya aur annual bhi same date ko, yeh galat hai; jinka half yearly nahi hai
   * unka koi aur exam ya test rakh lo, chalta hai"): refuses days on which one of these classes already has another exam or test of the year. The
   * first and the last day count as the exam's days.
   */
  private static async noClash(tenantId: string, yearId: Types.ObjectId, shape: Shape, whom: Whom, layout: SchoolLayout, self: Types.ObjectId | null, remedy = "Choose other days, or only classes that are not in it."): Promise<void> {
    const others = await Exam.find({
      ...LIVE,
      tenantId: asId(tenantId),
      academicYearId: yearId,
      ...(self ? { _id: { $ne: self } } : {}),
      startDate: { $lte: fromDay(shape.endDate) },
      endDate: { $gte: fromDay(shape.startDate) },
    })
      .sort({ startDate: 1, _id: 1 })
      .lean();
    if (others.length === 0) return;
    const wanted = new Set(audienceOf(whom, layout).classes.map((c) => c.id));
    for (const other of others) {
      const busy = audienceOf(other, layout).classes.filter((c) => wanted.has(c.id));
      if (busy.length === 0) continue;
      const names = busy.map((c) => c.name);
      const classes = names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
      const [from, to] = [toDay(other.startDate), toDay(other.endDate)];
      const days = from === to ? dayWithYear(from) : `${from.slice(0, 4) === to.slice(0, 4) ? shortDay(from) : dayWithYear(from)} to ${dayWithYear(to)}`;
      throw ApiError.conflict(`${other.name} (${days}) already has ${classes} on these days. ${remedy}`, "EXAM_CLASH");
    }
  }

  /** Refuses a new scope that leaves out a class that has papers in the exam (the first such class in the school's order is named). */
  private static async papersStayInside(tenantId: string, examId: unknown, whom: Whom, layout: SchoolLayout): Promise<void> {
    const papers = await ExamPaper.find({ ...LIVE, tenantId: asId(tenantId), examId: asId(String(examId)) }).select("classIds").lean();
    const used = new Set(papers.flatMap((p) => p.classIds.map(String)));
    const outside = layout.classes.find((c) => used.has(c._id.toString()) && !isInAudience(whom, c));
    if (outside) throw ApiError.conflict(`${outside.name} has papers in this exam: take them off first`, "PAPERS_OUTSIDE");
  }

  /**
   * Refuses a new scope that leaves out a class that has a room in the exam: the Rooms page lists only the exam's classes, so a room of a class
   * that left could not be edited or taken off any more, and its duty teacher would stay on duty for no one. Its rooms are taken off first (the duty goes with
   * its last room).
   */
  private static async roomsStayInside(tenantId: string, examId: unknown, whom: Whom, layout: SchoolLayout): Promise<void> {
    const rooms = await ExamRoom.find({ tenantId: asId(tenantId), examId: asId(String(examId)) }).select("classId").lean();
    const used = new Set(rooms.map((r) => r.classId.toString()));
    const outside = layout.classes.find((c) => used.has(c._id.toString()) && !isInAudience(whom, c));
    if (outside) throw ApiError.conflict(`${outside.name} has rooms in this exam: take them off first`, "ROOMS_OUTSIDE");
  }

  /** Refuses new days or school hours that leave papers of the exam outside them. */
  private static async papersStillFit(tenantId: string, examId: unknown, shape: Shape): Promise<void> {
    const papers = await ExamPaper.find({ ...LIVE, tenantId: asId(tenantId), examId: asId(String(examId)) }).select("date start duration parts").lean();
    const count = (what: (p: (typeof papers)[number]) => boolean) => papers.filter(what).length;
    const outsideDays = count((p) => [toDay(p.date), ...datedParts(p).map((x) => x.date)].some((d) => d < shape.startDate || d > shape.endDate));
    const outsideHours = shape.schoolStart === null || shape.schoolEnd === null ? 0 : count((p) => p.start < shape.schoolStart! || p.start + p.duration > shape.schoolEnd!);
    const say = (n: number, where: string) => `${n} ${n === 1 ? "paper falls" : "papers fall"} outside ${where}: move or take off ${n === 1 ? "it" : "them"} first`;
    if (outsideDays > 0) throw ApiError.conflict(say(outsideDays, "these days"), "PAPERS_OUTSIDE");
    if (outsideHours > 0) throw ApiError.conflict(say(outsideHours, "these school hours"), "PAPERS_OUTSIDE");
  }
}
