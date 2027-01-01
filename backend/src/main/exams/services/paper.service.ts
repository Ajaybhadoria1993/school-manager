import type { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Notify } from "../../notifications/services/events";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Subject } from "../../subjects/models/Subject";
import { Teacher } from "../../staff/models/Teacher";
import { MAX_PAPERS_PER_CLASS } from "../constants";
import { takersOf } from "../../subjects/services/choices";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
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
import { PAPER_OVER, heldParts, heldPapers } from "./held";
import { DAY_PASSED, dayPassed, daysOffBetween } from "./holidays";
import { isGiven } from "./marksRules";
import { testsOnPaperDays, type TestOnDay } from "./testsOnDay";
import { datedParts, sameDaysOf, samePartsOf, sittingsOf, totalOfParts, type PaperPart } from "./paperParts";

type Detail = { path: string; message: string };
const invalid = (details: Detail[]) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", details);

/** One paper to put in an exam, with the times as minutes after midnight. */
interface Row {
  subjectId: string;
  date: string;
  start: number;
  duration: number;
  /** "Oral": a part of the paper held apart from it, which takes its own hours. */
  part?: string;
}

/** Where a problem of row `i` is reported: "papers.1.date" when several rows are added, plain "date" when one paper is changed. */
type PathOf = (i: number, field: "date" | "startTime" | "durationMinutes" | "subjectId") => string;
type SentPart = { name: string; max: number | null; date?: string | null; startTime?: string | null; endTime?: string | null };
type Dated = { date: Date; parts: PaperPart[] };

/** The lines as they are kept: a day and a time of their own only when they are not the paper's; one sent without them keeps those it has (`was`). */
const keptParts = (sent: SentPart[], paper: Pick<Row, "date" | "start" | "duration">, was?: Pick<IExamPaper, "date" | "parts">): PaperPart[] =>
  sent.map((p) => {
    const before = was?.parts?.find((w) => nameKeyOf(w.name) === nameKeyOf(p.name));
    const day = p.date === undefined ? (before?.date ? toDay(before.date) : null) : p.date;
    const date = day && day !== paper.date ? fromDay(day) : null;
    const own = p.startTime === undefined ? { start: before?.start ?? null, duration: before?.duration ?? null } : ownTime(p);
    const together = !date && own.start === paper.start && own.duration === paper.duration;
    return { name: p.name, max: p.max, date, ...(together ? { start: null, duration: null } : own) };
  });
const ownTime = (p: SentPart): { start: number | null; duration: number | null } => {
  const [start, end] = [p.startTime, p.endTime].map((t) => (t ? clockToMinutes(t) : null));
  return start === null || end === null ? { start: null, duration: null } : { start, duration: end - start };
};
const GRADE_HAS_NO_MARKS = "A subject given as a grade has no marks: give every part as a grade";
const allGrades = (parts: readonly { max?: number | null }[]) => parts.length > 0 && parts.every((p) => (p.max ?? null) === null);
/** Given as a grade or not: a paper with parts is when every part of it is (2027-01-01, the owner: "written marks ho, oral grade ho"); one with none, as it is said. */
const asGrade = (said: boolean | undefined, parts: readonly SentPart[] | undefined) => (parts && parts.length > 0 ? allGrades(parts) || said : said);
/** A part keeps the time it had. */
const sameTime = (a: PaperPart, b: PaperPart) => (a.start ?? null) === (b.start ?? null) && (a.duration ?? null) === (b.duration ?? null);

/** What a paper takes of a class's days: its own hours, and those of each part held apart. */
export const rowsOf = (p: Pick<IExamPaper, "subjectId" | "date" | "start" | "duration" | "parts">): Row[] => {
  const subjectId = p.subjectId.toString();
  return [{ subjectId, date: toDay(p.date), start: p.start, duration: p.duration }, ...sittingsOf(p).map((s) => ({ subjectId, date: s.date, start: s.start, duration: s.duration, part: s.name }))];
};

/** The papers that have something on one of these days: themselves, or a part held on its own day. */
export const onDays = (days: string[]) => {
  const dates = [...new Set(days)].map(fromDay);
  return { $or: [{ date: { $in: dates } }, { "parts.date": { $in: dates } }] };
};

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
    const lined = input.papers.flatMap((p, i) => (p.gradeOnly && p.parts?.length && !allGrades(p.parts) ? [{ path: `papers.${i}.parts`, message: GRADE_HAS_NO_MARKS }] : []));
    if (lined.length > 0) throw invalid(lined);
    const parts = input.papers.map((p, i) => keptParts(p.parts ?? [], rows[i]));
    for (const [i, lines] of parts.entries()) await PaperService.checkPartDays(tenantId, exam, { date: fromDay(rows[i].date), parts: lines }, input.classIds, (at) => `papers.${i}.parts.${at}.date`);
    await PaperService.checkClashes(exam, input.classIds, classNames, rows.flatMap((r, i) => rowsOf({ ...r, subjectId: asId(r.subjectId), date: fromDay(r.date), parts: parts[i] })));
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
        maxMarks: p.gradeOnly ? null : p.parts && p.parts.length > 0 ? totalOfParts(parts[i]) : (p.maxMarks ?? null),
        parts: parts[i],
        gradeOnly: asGrade(p.gradeOnly, p.parts) ?? null,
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
  static async update(tenantId: string, examId: string, paperId: string, sent: UpdatePaperInput, actorId: string): Promise<PaperDto & { testsThatDay: TestOnDay[] }> {
    const exam = await ExamService.find(tenantId, examId);
    const current = await PaperService.findPaper(tenantId, exam._id, paperId);
    if (current.inactiveAt) throw PAPER_INACTIVE();
    // Over: nothing of it changes, for anybody (2026-12-31, the owner; held.ts), but the day of an oral or a practical that is still to come.
    const over = (await heldPapers(asId(tenantId), [current])).size > 0;
    const gone = await heldParts(asId(tenantId), current);
    // Given as a grade, a paper is out of nothing. Turned from marks to a grade or back with nothing said of its parts, it loses them: they were given the other way.
    if (sent.gradeOnly && sent.parts?.length && !allGrades(sent.parts)) throw invalid([{ path: "parts", message: GRADE_HAS_NO_MARKS }]);
    const said = sent.gradeOnly !== undefined || (!!sent.parts && !samePartsOf(current.parts, sent.parts.map(({ name, max }) => ({ name, max }))));
    const gradeOnly = said ? !!(asGrade(sent.gradeOnly, sent.parts) ?? (sent.parts?.length ? false : current.gradeOnly)) : !!current.gradeOnly;
    const turned = sent.gradeOnly !== undefined && !sent.parts && !!current.parts?.length && gradeOnly !== allGrades(current.parts);
    const input: UpdatePaperInput = over ? sent : { ...sent, ...(gradeOnly ? { maxMarks: null } : {}), ...(turned ? { parts: [] } : {}), ...(said ? { gradeOnly } : {}) };
    if (over && !PaperService.onlyComingDays(current, input, gone)) throw PAPER_OVER();
    const classIds = input.classIds ?? current.classIds.map((c) => c.toString());
    const row: Row = {
      subjectId: input.subjectId ?? current.subjectId.toString(),
      date: input.date ?? toDay(current.date),
      start: input.startTime ? clockToMinutes(input.startTime)! : current.start,
      duration: input.durationMinutes ?? current.duration,
    };
    // A paper in lines is out of what they add up to: sent lines set it; a different number sent for a paper that has lines is refused.
    const lines = input.parts && keptParts(input.parts, row, current);
    const lined = (lines ?? current.parts ?? []).length > 0;
    const maxMarks = lines && lines.length > 0 ? totalOfParts(lines) : input.maxMarks;
    if (lines === undefined && lined && input.maxMarks !== undefined && input.maxMarks !== (current.maxMarks ?? null)) {
      throw invalid([{ path: "maxMarks", message: "This paper is out of what its lines add up to: change the lines" }]);
    }
    const after: Dated = { date: fromDay(row.date), parts: lines ?? keptParts((current.parts ?? []).map((p) => ({ name: p.name, max: p.max ?? null })), row, current) };
    // An oral that has been held stays as it was written, and so does what it was held for.
    const keeps = [...gone].every((name) => {
      const then = current.parts!.find((p) => p.name === name)!;
      const now = after.parts.find((p) => nameKeyOf(p.name) === nameKeyOf(name));
      return !!now && now.max === (then.max ?? null) && toDay(now.date ?? after.date) === toDay(then.date!) && sameTime(now, then);
    });
    if (gone.size > 0 && (!keeps || row.subjectId !== current.subjectId.toString())) throw ApiError.conflict(`${[...gone].join(", ")} has been held, so it cannot be changed.`, "PAPER_OVER");
    await PaperService.marksStillFit(tenantId, current, { days: after, classIds, subjectId: row.subjectId, date: row.date, maxMarks, parts: lines, gradeOnly });
    const classNames = await PaperService.checkClassesAndSubjects(tenantId, exam, classIds, [row.subjectId], (_i, f) => f);
    await PaperService.checkMarkTeachers(tenantId, [input.teacherId], () => "teacherId");
    PaperService.checkRows(exam, [row], (_i, f) => f);
    // A paper lost to a holiday may stay on its day, though the day has passed: only a move to a day, and a class
    // that is added to it, are checked.
    if (row.date !== toDay(current.date)) {
      if (dayPassed(row.date)) throw invalid([{ path: "date", message: DAY_PASSED }]);
      await PaperService.checkSchoolDays(tenantId, [row], classIds);
    } else {
      const had = new Set(current.classIds.map((c) => c.toString()));
      await PaperService.checkSchoolDays(tenantId, [row], classIds.filter((c) => !had.has(c)));
    }
    await PaperService.checkPartDays(tenantId, exam, after, classIds, (at) => `parts.${at}.date`, current);
    await PaperService.checkClashes(exam, classIds, classNames, rowsOf({ ...row, subjectId: asId(row.subjectId), ...after }), [current._id]);
    await PaperService.checkSubjectsOnce(exam, classIds, classNames, [row], current._id);

    const set: Record<string, unknown> = { classIds: classIds.map(asId), subjectId: asId(row.subjectId), date: fromDay(row.date), start: row.start, duration: row.duration };
    if (maxMarks !== undefined) set.maxMarks = maxMarks;
    if (input.gradeOnly !== undefined) set.gradeOnly = input.gradeOnly;
    // Moving the paper to the day of its oral puts the two together again.
    if (lines !== undefined || !sameDaysOf(current, after)) set.parts = after.parts;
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
      !!current.gradeOnly !== !!updated.gradeOnly ||
      !samePartsOf(current.parts, updated.parts) ||
      !sameDaysOf(current, updated) ||
      wasClasses.slice().sort().join() !== classIds.slice().sort().join();
    if (differs) {
      const taken = wasClasses.filter((c) => !classIds.includes(c));
      Notify.examPaperChanged(tenantId, actorId, {
        exam: { id: exam._id.toString(), name: exam.name },
        yearId: exam.academicYearId,
        subjectName: dto.subject.name,
        when: [`${shortDay(dto.date)}, ${clock12(updated.start)} to ${clock12(updated.start + updated.duration)}`, ...sittingsOf(updated).map((p) => `${p.name} on ${shortDay(p.date)}, ${clock12(p.start)} to ${clock12(p.start + p.duration)}`)].join(" · "),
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

  /** What is sent changes nothing but the days and times of lines that have not been held: all that a paper whose own day has passed still takes. */
  private static onlyComingDays(current: IExamPaper, input: UpdatePaperInput, gone: Set<string>): boolean {
    const was = datedParts(current);
    if (!was.some((p) => !gone.has(p.name)) || !input.parts) return false;
    const day = toDay(current.date);
    const same = (sent: unknown, kept: unknown) => sent === undefined || (sent ?? null) === (kept ?? null);
    const classes = current.classIds.map((c) => c.toString()).sort().join();
    const next = keptParts(input.parts, { date: day, start: current.start, duration: current.duration }, current);
    return (
      same(input.subjectId, current.subjectId.toString()) &&
      same(input.date, day) &&
      (input.startTime === undefined || clockToMinutes(input.startTime) === current.start) &&
      same(input.durationMinutes, current.duration) &&
      same(input.topic, current.topic) &&
      same(input.teacherId, current.teacherId?.toString()) &&
      same(input.maxMarks, current.maxMarks) &&
      (input.gradeOnly === undefined || input.gradeOnly === !!current.gradeOnly) &&
      (input.classIds === undefined || [...input.classIds].sort().join() === classes) &&
      samePartsOf(current.parts, next) &&
      // A line held with the paper stays with it, and a coming one is not put on the day that has passed.
      next.every((p) => was.some((w) => nameKeyOf(w.name) === nameKeyOf(p.name)) === !!p.date) &&
      next.every((p, i) => !!p.date || sameTime(p, current.parts![i]))
    );
  }

  /** A line's own day is like a paper's: inside the exam, not passed, and with school. Only a day that is new for the line, and a class that is new on the paper, are checked. */
  private static async checkPartDays(tenantId: string, exam: IExam, paper: Dated, classIds: string[], pathOf: (at: number) => string, was?: IExamPaper): Promise<void> {
    const first = toDay(exam.startDate);
    const last = toDay(exam.endDate);
    const had = new Map((was ? datedParts(was) : []).map((p) => [nameKeyOf(p.name), p.date]));
    const before = new Set(was?.classIds.map((c) => c.toString()));
    const problems: Detail[] = [];
    const asked: { date: string; classIds: string[] }[] = [];
    paper.parts.forEach((p, at) => {
      if (!p.date) return;
      const date = toDay(p.date);
      const stays = had.get(nameKeyOf(p.name)) === date;
      if (date < first || date > last) problems.push({ path: pathOf(at), message: first === last ? `${p.name}: choose ${shortDay(first)}, the day of this exam` : `${p.name}: choose a day from ${shortDay(first)} to ${shortDay(last)}, the days of this exam` });
      else if (!stays && dayPassed(date)) problems.push({ path: pathOf(at), message: DAY_PASSED });
      else asked.push({ date, classIds: stays ? classIds.filter((c) => !before.has(c)) : classIds });
    });
    if (problems.length > 0) throw invalid(problems);
    for (const { date, classIds: whose } of asked) await PaperService.checkSchoolDays(tenantId, [{ date }], whose);
  }

  /** Marks entered for a paper hold it steady: its subject and the classes that have marks stay, it is not moved to a day that has not come, and it stays out of enough marks. */
  private static async marksStillFit(tenantId: string, current: IExamPaper, next: { days: Dated; classIds: string[]; subjectId: string; date: string; maxMarks: number | null | undefined; parts?: PaperPart[]; gradeOnly: boolean }): Promise<void> {
    const entered = await ExamMark.find({ tenantId: asId(tenantId), paperId: current._id }).select("classId marks absent parts outOf").lean();
    if (entered.length === 0) return;
    const held = (what: string) => ApiError.conflict(`Marks are entered for this paper: ${what}`, "PAPER_HAS_MARKS");
    if (next.subjectId !== current.subjectId.toString()) throw held("its subject cannot change");
    if (next.gradeOnly !== !!current.gradeOnly) throw held(current.gradeOnly ? "it stays a grade" : "it stays in marks");
    // The lines marks were entered on stay (2026-12-23): changing them would move marks already given.
    if (next.parts !== undefined && !samePartsOf(current.parts, next.parts)) throw held("its lines cannot change");
    const kept = new Set(next.classIds);
    if (entered.some((m) => !kept.has(m.classId.toString()))) throw held("a class that has marks cannot be taken off it");
    // A line with marks in it stays on a day that has come; one that still waits for its marks can be moved.
    const today = todayInIndia();
    const apart = datedParts(next.days);
    const given = (name: string) => entered.some((m) => (m.parts ?? []).some((p) => nameKeyOf(p.name) === nameKeyOf(name) && isGiven(p)));
    const own = next.days.parts.filter((p) => !p.date).map((p) => p.name);
    const ownGiven = apart.length === 0 && datedParts(current).length === 0 ? true : entered.some((m) => m.absent || !m.parts?.length) || own.some(given);
    if ((next.date !== toDay(current.date) && next.date > today && ownGiven) || apart.some((p) => p.date > today && given(p.name))) throw held("it cannot be moved to a day that has not come");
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
    // Over (2026-12-31): it is not taken off, and one that was off on its day is not put among the papers that were written, unless it has marks.
    const over = (await heldPapers(asId(tenantId), [current])).size > 0 || (active && (await ExamService.locks(exam)).closed);
    const begun = over || (!active && (await heldParts(asId(tenantId), current)).size > 0);
    if (begun && !(active && (await ExamMark.exists({ tenantId: asId(tenantId), paperId: current._id })))) throw PAPER_OVER();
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
      await PaperService.checkClashes(exam, classIds, classNames, rowsOf(paper), [paper._id]);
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
  static checkRows(exam: IExam, rows: Row[], pathOf: PathOf): void {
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
  private static async checkSchoolDays(tenantId: string, rows: Pick<Row, "date">[], classIds: string[]): Promise<void> {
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

  /** A child is never in two papers (or an oral of one and another) that overlap on one day: not among these rows, and not against any paper of the year (this exam's or another's). */
  static async checkClashes(exam: IExam, classIds: string[], classNames: Map<string, { name: string; order: number }>, rows: Row[], ignore: Types.ObjectId[] = []): Promise<void> {
    const school = asId(String(exam.tenantId));
    const twice = await PaperService.seatsTwice(school, exam.academicYearId, classIds);
    const hint = (undecided: boolean) => (undecided ? ". Say who takes which in Student subjects first" : "");
    const span = (r: Row) => ({ start: r.start, end: r.start + r.duration });
    /** "English", "English (Oral)". */
    const named = async (r: Row) => `${(await Subject.findOne({ tenantId: school, _id: asId(r.subjectId) }).select("name").lean())?.name ?? "a paper"}${r.part ? ` (${r.part})` : ""}`;
    const ordered = [...classIds].sort((x, y) => (classNames.get(x)?.order ?? 0) - (classNames.get(y)?.order ?? 0));
    for (let a = 0; a < rows.length; a++) {
      for (let b = a + 1; b < rows.length; b++) {
        if (rows[a].date !== rows[b].date || !overlaps(span(rows[a]), span(rows[b]))) continue;
        const clash = twice(ordered, rows[a].subjectId, rows[b].subjectId);
        if (clash && !rows[a].part && !rows[b].part) throw ApiError.conflict(`Two papers in this list overlap on ${shortDay(rows[a].date)}: change one of the times${hint(clash.undecided)}`, "PAPER_CLASH");
        if (clash) throw ApiError.conflict(`${await named(rows[a])} and ${await named(rows[b])} are at the same time on ${shortDay(rows[a].date)}: change the time or the day of one${hint(clash.undecided)}`, "PAPER_CLASH");
      }
    }
    const existing = await ExamPaper.find({
      ...LIVE,
      tenantId: school,
      examId: { $nin: await inactiveExamIds(school) },
      academicYearId: exam.academicYearId,
      ...onDays(rows.map((r) => r.date)),
      classIds: { $in: classIds.map(asId) },
      _id: { $nin: ignore },
    }).lean();
    for (const found of existing) {
      const had = new Set(found.classIds.map((c) => c.toString()));
      const shared = ordered.filter((c) => had.has(c));
      for (const [row, taken] of rows.flatMap((r) => rowsOf(found).map((t) => [r, t] as const))) {
        if (row.date !== taken.date || !overlaps(span(row), span(taken))) continue;
        const clash = twice(shared, row.subjectId, found.subjectId.toString());
        if (!clash) continue;
        const [subject, other] = await Promise.all([named(taken), Exam.findOne({ tenantId: school, _id: found.examId }).select("name").lean()]);
        throw ApiError.conflict(
          `${classNames.get(clash.classId)?.name ?? "A class"} already has ${subject} from ${clock12(taken.start)} to ${clock12(taken.start + taken.duration)} on ${shortDay(taken.date)} (${other?.name ?? "another exam"})${hint(clash.undecided)}`,
          "PAPER_CLASH"
        );
      }
    }
  }
}
