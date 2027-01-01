import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { seatedIn } from "../../academics/services/viewedYear";
import { childrenOf } from "../../classroom/services/children";
import { myClassesOf } from "../../classroom/services/myClass.service";
import { withPapersGiven } from "./markers";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { fullName } from "../../students/services/shared";
import { Allotment } from "../../subjects/models/Allotment";
import { Subject } from "../../subjects/models/Subject";
import { onPaper, takersOf } from "../../subjects/services/choices";
import { resolveUnit, sectionedName, shownName, shownUnits, type Unit } from "../../timetable/services/unit";
import { taughtIn } from "../../timetable/services/myWeek.service";
import { unitKey as worldKey, type World } from "../../timetable/services/world";
import { minutesToClock } from "../../timetable/time";
import { Exam } from "../models/Exam";
import { ExamMark, type IExamMark } from "../models/ExamMark";
import { ExamPaper, type IExamPaper } from "../models/ExamPaper";
import { EXAM_NOT_FOUND, asId, ownOutOf, toDay } from "./dto";
import { LIVE } from "./live";
import { isDone, lineNotes, type LineNotes } from "./marksRules";
import { spanOf } from "./paperParts";
import { ExamPublish } from "../models/ExamPublish";
import { PUBLISHED, sentCounts, stateOf, unitKey, type ReportStateDto } from "./published";

/**
 * Result (2026-12-04): a teacher's marksheets (one per paper and class of a subject they teach), and for the school how each class did and every
 * child of a class with their marks. A child's percent is the marks they got over what those papers are out of; an absent paper is 0 of its full
 * marks (2026-12-04) and one not entered yet is left out, the same rule as the parent's page and the report card.
 */

export interface TeacherSheetDto {
  paperId: string;
  classId: string;
  sectionId: string | null;
  label: string;
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  topic: string | null;
  /** The paper's day has come: marks can be entered. */
  held: boolean;
  maxMarks: number | null;
  /** Given as a grade: in no total. */
  gradeOnly: boolean;
  children: number;
  marked: number;
}

export interface ClassSummaryDto {
  classId: string;
  sectionId: string | null;
  label: string;
  students: number;
  /** The papers of the class in this exam, and those with a result for every child. */
  subjects: number;
  done: number;
  /** Of the children who sat, each by the papers they sat (satPercent). */
  average: number | null;
  highest: number | null;
  /** Where the class's report cards stand, for the school's Result list (2026-12-17): what still waits, and whether the parents can see them. */
  report: ReportStateDto;
}

export interface ClassResultDto {
  classId: string;
  sectionId: string | null;
  label: string;
  /** `takers`: how many of the children are on the paper (they take its subject, or were given marks in it); `marked`: how many of those have a result. */
  papers: { id: string; subject: { id: string; name: string }; date: string; held: boolean; maxMarks: number | null; gradeOnly: boolean; marked: number; takers: number }[];
  students: {
    id: string;
    name: string;
    admissionNumber: string;
    rollNumber: number | null;
    /** One per paper, in the papers' order; null while nothing is entered. */
    results: (({ marks: number | null; absent: boolean; outOf: number | null; grade?: string } & LineNotes) | null)[];
    total: number | null;
    outOf: number;
    percent: number | null;
    /** The papers (by id) of subjects this child does not take: nothing is waited for in them. */
    notTaking?: string[];
  }[];
  /** The subjects given to this class that have no paper in the exam (2026-12-31): said before publishing, in case one was forgotten. Left out when there is none. */
  noPaper?: string[];
}

/** Who a class's marks of one paper wait for or came from (2026-12-31): the subject's teachers there, and who entered the ones that are in. */
export interface PaperPeopleDto {
  teachers: string[];
  enteredBy: string[];
}

const percentOf = (marks: number, max: number) => Math.round((marks / max) * 100);

/**
 * What a child counts in the class average (2027-01-01, the owner): their percent of the papers they sat, as the average said when marks are saved; null for one who
 * sat none. In the child's own percent an absent paper stays 0 of its marks.
 */
function satPercent(results: ClassResultDto["students"][number]["results"]): number | null {
  const sat = results.flatMap((r) => (r && !r.absent && r.marks !== null && r.outOf ? [{ marks: r.marks, outOf: r.outOf }] : []));
  return sat.length === 0 ? null : percentOf(sat.reduce((a, r) => a + r.marks, 0), sat.reduce((a, r) => a + r.outOf, 0));
}

/** The most students a search answers with; more than this and the name typed is too short to be of use. */
const FOUND_MOST = 50;

const sameUnit = (row: Pick<IExamMark, "classId" | "sectionId">, unit: { classId: string; sectionId: string | null }) =>
  row.classId.toString() === unit.classId && (row.sectionId?.toString() ?? null) === unit.sectionId;

/** The papers of an exam in the order they are written, with their subjects' names. */
async function papersOf(school: Types.ObjectId, examId: Types.ObjectId) {
  const papers = await ExamPaper.find({ ...LIVE, tenantId: school, examId }).lean();
  const subjects = await Subject.find({ tenantId: school, _id: { $in: papers.map((p) => p.subjectId) } }).select("name").lean();
  const names = new Map(subjects.map((s) => [s._id.toString(), s.name]));
  const nameOf = (p: IExamPaper) => names.get(p.subjectId.toString()) ?? "A subject";
  papers.sort((a, b) => a.date.getTime() - b.date.getTime() || a.start - b.start || nameOf(a).localeCompare(nameOf(b)));
  return { papers, nameOf };
}

const takes = (paper: IExamPaper, classId: string) => paper.classIds.some((c) => c.toString() === classId);

export class ResultsService {
  /** The signed-in teacher's marksheets of one exam of the running year: by paper, then the school's class order. */
  static async teacher(tenantId: string, userId: string, examId: string): Promise<{ exam: { id: string; name: string }; sheets: TeacherSheetDto[]; heldClasses: number }> {
    const school = asId(tenantId);
    const yearId = await AcademicYearService.activeYearId(tenantId);
    const exam = yearId ? await Exam.findOne({ ...LIVE, _id: examId, tenantId: school, academicYearId: yearId }).select("name").lean() : null;
    if (!exam) throw EXAM_NOT_FOUND();
    const [{ papers, nameOf }, mine, marks] = await Promise.all([
      papersOf(school, exam._id),
      myClassesOf(tenantId, userId).then((m) => withPapersGiven(tenantId, m)),
      ExamMark.find({ tenantId: school, examId: exam._id }).lean(),
    ]);
    const today = todayInIndia();
    const wanted = papers.flatMap((paper) => (mine?.classes ?? []).filter((c) => takes(paper, c.classId) && c.subjects.includes(nameOf(paper))).map((c) => ({ paper, c })));

    // Each class (section) is read once, however many papers it has.
    const units = new Map<string, Promise<{ label: string; ids: Set<string> }>>();
    const unitOf = (classId: string, sectionId: string | null) => {
      const key = `${classId}:${sectionId ?? ""}`;
      let found = units.get(key);
      if (!found) {
        found = resolveUnit(tenantId, classId, sectionId).then(async (unit) => ({ label: await shownName(tenantId, unit), ids: new Set((await childrenOf(tenantId, unit)).map((c) => c.id)) }));
        units.set(key, found);
      }
      return found;
    };

    // Each sheet lists only the children who take its subject; a sheet nobody takes is not one of the teacher's.
    const seated = await Promise.all(wanted.map(({ c }) => unitOf(c.classId, c.sectionId)));
    const takers = await takersOf(school, yearId!, [...new Set(seated.flatMap((u) => [...u.ids]))]);
    const made = await Promise.all(
      wanted.map(async ({ paper, c }): Promise<TeacherSheetDto | null> => {
        const { label, ids } = await unitOf(c.classId, c.sectionId);
        const ofPaper = new Map(marks.filter((m) => m.paperId.equals(paper._id)).map((m) => [m.studentId.toString(), m]));
        const on = new Set([...ids].filter((id) => onPaper(takers, id, paper.subjectId.toString(), ofPaper.get(id))));
        if (ids.size > 0 && on.size === 0) return null;
        const rows = marks.filter((m) => m.paperId.equals(paper._id) && sameUnit(m, c) && on.has(m.studentId.toString()) && isDone(m));
        return {
          paperId: paper._id.toString(),
          classId: c.classId,
          sectionId: c.sectionId,
          label,
          subject: { id: paper.subjectId.toString(), name: nameOf(paper) },
          date: toDay(paper.date),
          startTime: minutesToClock(paper.start),
          topic: paper.topic ?? null,
          held: spanOf(paper).first <= today,
          maxMarks: paper.gradeOnly ? null : (ownOutOf(rows) ?? paper.maxMarks ?? null),
          gradeOnly: !!paper.gradeOnly,
          children: on.size,
          marked: rows.length,
        };
      })
    );
    const sheets = made.filter((s): s is TeacherSheetDto => s !== null);
    return { exam: { id: exam._id.toString(), name: exam.name }, sheets, heldClasses: mine?.classes.filter((c) => c.post).length ?? 0 };
  }

  /**
   * How each class (section) with a paper in the exam did, and where its report cards stand. `canPublish`: the reader is the school itself (admin, principal),
   * who publishes any class; a staff member who only reads the results is told no.
   */
  static async school(tenantId: string, examId: string, canPublish = false): Promise<{ classes: ClassSummaryDto[] }> {
    const read = await ResultsService.read(tenantId, examId);
    const records = await ExamPublish.find({ tenantId: asId(tenantId), examId: asId(examId), ...PUBLISHED }).lean();
    const sent = await sentCounts(asId(tenantId), asId(examId));
    const classes = read.units
      .filter((u) => read.papers.some((p) => takes(p, u.classId)))
      .map((unit): ClassSummaryDto => {
        const result = ResultsService.classOf(read, unit);
        const percents = result.students.flatMap((s) => (s.percent === null ? [] : [s.percent]));
        const sat = result.students.flatMap((s) => satPercent(s.results) ?? []);
        return {
          classId: result.classId,
          sectionId: result.sectionId,
          label: result.label,
          students: result.students.length,
          subjects: result.papers.length,
          done: result.students.length === 0 ? 0 : result.papers.filter((p) => p.marked === p.takers).length,
          average: sat.length === 0 ? null : Math.round(sat.reduce((a, b) => a + b, 0) / sat.length),
          highest: percents.length === 0 ? null : Math.max(...percents),
          report: stateOf(result, records.find((r) => r.classId.toString() === unit.classId && (r.sectionId?.toString() ?? null) === unit.sectionId), canPublish, sent.get(unitKey(unit)) ?? 0, canPublish),
        };
      });
    return { classes };
  }

  /**
   * The marksheet of every class (section) the signed-in teacher holds a post in (2026-12-09, user: "class teacher ke paas poori marksheet, exam se
   * pehle bhi dikhe, marks aate jaye"): every subject of the class as a column and every child as a row, blank until the subject teachers enter marks.
   * A class with no paper in the exam is left out.
   */
  static async teacherClasses(tenantId: string, userId: string, examId: string, sends = false): Promise<{
    exam: { id: string; name: string };
    classes: (Omit<ClassResultDto, "papers"> & { papers: (ClassResultDto["papers"][number] & PaperPeopleDto)[]; report: ReportStateDto })[];
  }> {
    const school = asId(tenantId);
    const yearId = await AcademicYearService.activeYearId(tenantId);
    const exam = yearId ? await Exam.findOne({ ...LIVE, _id: examId, tenantId: school, academicYearId: yearId }).select("name").lean() : null;
    if (!exam) throw EXAM_NOT_FOUND();
    const mine = await myClassesOf(tenantId, userId);
    const held = mine?.classes.filter((c) => c.post) ?? [];
    if (!mine || held.length === 0) return { exam: { id: exam._id.toString(), name: exam.name }, classes: [] };
    const read = await ResultsService.read(tenantId, examId, [...new Set(held.map((c) => c.classId))]);
    // Where the report cards stand for each class (2026-12-17): what is still to come, and published or not. Only the class teacher (not a helper) publishes.
    const records = await ExamPublish.find({ tenantId: school, examId: exam._id, ...PUBLISHED }).lean();
    const sent = await sentCounts(school, exam._id);
    const classes = read.units
      .filter((u) => held.some((c) => c.classId === u.classId && c.sectionId === u.sectionId) && read.papers.some((p) => takes(p, u.classId)))
      .map((unit) => {
        const result = ResultsService.classOf(read, unit);
        const post = held.find((c) => c.classId === unit.classId && c.sectionId === unit.sectionId)?.post;
        const record = records.find((r) => r.classId.toString() === unit.classId && (r.sectionId?.toString() ?? null) === unit.sectionId);
        const papers = result.papers.map((p) => ({ ...p, ...ResultsService.peopleOf(read, mine.world, unit, p.id) }));
        return { ...result, papers, report: stateOf(result, record, post === "class_teacher" || post === "mother_teacher", sent.get(unitKey(unit)) ?? 0, sends) };
      });
    return { exam: { id: exam._id.toString(), name: exam.name }, classes };
  }

  /** A paper with its own teacher (an oral) is theirs alone; any other is the teachers' the class has for its subject. */
  private static peopleOf(read: Awaited<ReturnType<typeof ResultsService.read>>, world: World, unit: Unit, paperId: string): PaperPeopleDto {
    const paper = read.papers.find((p) => p._id.toString() === paperId)!;
    const own = paper.teacherId?.toString();
    const key = worldKey(unit.classId, unit.sectionId);
    const teachers = [...world.teachers].filter(([id, t]) => (own ? id === own : t.isActive && taughtIn(world, key, id).subjects.includes(read.nameOf(paper))));
    const enteredBy = read.marks.filter((m) => m.paperId.equals(paper._id) && sameUnit(m, unit)).map((m) => m.enteredBy.name);
    return { teachers: teachers.map(([, t]) => t.name), enteredBy: [...new Set(enteredBy)] };
  }

  /** The students of the exam whose name or admission number holds what was typed, under their own class (its columns differ from another's). */
  static async search(tenantId: string, examId: string, typed: string): Promise<{ classes: ClassResultDto[]; more: boolean }> {
    const read = await ResultsService.read(tenantId, examId);
    const wanted = typed.toLowerCase();
    const classes: ClassResultDto[] = [];
    let left = FOUND_MOST;
    let more = false;
    for (const unit of read.units) {
      if (!read.papers.some((p) => takes(p, unit.classId))) continue;
      const result = ResultsService.classOf(read, unit);
      const found = result.students.filter((s) => s.name.toLowerCase().includes(wanted) || s.admissionNumber.toLowerCase().includes(wanted));
      if (found.length === 0) continue;
      if (found.length > left) more = true;
      if (left > 0) classes.push({ ...result, students: found.slice(0, left) });
      left = Math.max(0, left - found.length);
    }
    return { classes, more };
  }

  /** Every child of one class (section) with their marks paper by paper. */
  static async ofClass(tenantId: string, examId: string, query: { classId: string; sectionId: string }): Promise<ClassResultDto> {
    const sectionId = query.sectionId === "none" ? null : query.sectionId;
    const read = await ResultsService.read(tenantId, examId, query.classId);
    const unit = read.units.find((u) => u.classId === query.classId && u.sectionId === sectionId);
    if (!unit) throw ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
    return ResultsService.classOf(read, unit);
  }

  /** The exam's papers, the classes of the year being looked at with their children (one class's when asked), and the exam's marks. */
  private static async read(tenantId: string, examId: string, classId?: string | string[]) {
    const school = asId(tenantId);
    const yearId = await AcademicYearService.shownYearId(tenantId);
    const exam = yearId ? await Exam.findOne({ ...LIVE, _id: examId, tenantId: school, academicYearId: yearId }).select("_id").lean() : null;
    if (!yearId || !exam) throw EXAM_NOT_FOUND();
    const [{ papers, nameOf }, units] = await Promise.all([papersOf(school, exam._id), shownUnits(tenantId)]);
    const classIds = classId ? [classId].flat() : [...new Set(papers.flatMap((p) => p.classIds.map((c) => c.toString())))];
    const seats = await Enrolment.find({ tenantId: school, academicYearId: yearId, classId: { $in: classIds.map(asId) }, ...seatedIn(yearId) })
      .select("studentId classId sectionId rollNumber")
      .lean();
    // Only the marks of the children read here (code review, 2026-12-18): one class's Preview or Publish no longer reads the whole school's marks. Marks are
    // still read by child, so a child who changed section keeps theirs.
    const [students, marks] = await Promise.all([
      Student.find({ tenantId: school, _id: { $in: seats.map((s) => s.studentId) }, ...seatedIn(yearId) })
        .select("firstName lastName admissionNumber")
        .lean(),
      ExamMark.find({ tenantId: school, examId: exam._id, studentId: { $in: seats.map((s) => s.studentId) } }).lean(),
    ]);
    const resultOf = new Map(marks.map((m) => [`${m.paperId.toString()}:${m.studentId.toString()}`, m]));
    const [takers, allotted] = await Promise.all([
      takersOf(school, yearId, seats.map((s) => s.studentId)),
      Allotment.find({ tenantId: school, academicYearId: yearId, classId: { $in: classIds.map(asId) } }).select("classId sectionId subjectId").sort({ position: 1 }).lean(),
    ]);
    // Dance, Games and other activities are not written as papers: only the school's academic subjects still taught.
    const written = await Subject.find({ tenantId: school, _id: { $in: allotted.map((a) => a.subjectId) }, category: "academic", isActive: true }).select("name").lean();
    return { allotted, written: new Map(written.map((s) => [s._id.toString(), s.name])), takers, papers, nameOf, units, marks, seats, studentOf: new Map(students.map((s) => [s._id.toString(), s])), resultOf, today: todayInIndia() };
  }

  private static classOf(read: Awaited<ReturnType<typeof ResultsService.read>>, unit: Unit): ClassResultDto {
    const children = read.seats
      .filter((e) => e.classId.toString() === unit.classId && (e.sectionId?.toString() ?? null) === unit.sectionId)
      .flatMap((e) => {
        const s = read.studentOf.get(e.studentId.toString());
        return s ? [{ id: s._id.toString(), name: fullName(s), admissionNumber: s.admissionNumber, rollNumber: e.rollNumber ?? null }] : [];
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    // Who is on each paper; a paper none of these children is on is not this class's (another section's subject).
    const rowOf = (p: IExamPaper, childId: string) => read.resultOf.get(`${p._id.toString()}:${childId}`);
    const on = (p: IExamPaper, childId: string) => onPaper(read.takers, childId, p.subjectId.toString(), rowOf(p, childId));
    const papers = read.papers.filter((p) => takes(p, unit.classId) && (children.length === 0 || children.some((c) => on(p, c.id))));
    const sections = read.units.filter((u) => u.classId === unit.classId && u.sectionId !== null).length;
    // Forgotten papers: what this class (section) studies, that a child here takes, with no paper for the class in the exam.
    const withPaper = new Set(read.papers.filter((p) => takes(p, unit.classId)).map((p) => p.subjectId.toString()));
    const noPaper = read.allotted
      .filter((a) => sameUnit(a, unit))
      .map((a) => a.subjectId.toString())
      .filter((id) => !withPaper.has(id) && children.some((c) => read.takers.takes(c.id, id)))
      .flatMap((id) => read.written.get(id) ?? []);
    return {
      classId: unit.classId,
      sectionId: unit.sectionId,
      label: unit.sectionName ? sectionedName(unit.className, unit.sectionName, sections) : unit.className,
      ...(noPaper.length > 0 ? { noPaper } : {}),
      papers: papers.map((p) => {
        const taking = new Set(children.filter((c) => on(p, c.id)).map((c) => c.id));
        const rows = read.marks.filter((m) => m.paperId.equals(p._id) && taking.has(m.studentId.toString()) && isDone(m));
        return {
          id: p._id.toString(),
          subject: { id: p.subjectId.toString(), name: read.nameOf(p) },
          date: toDay(p.date),
          held: spanOf(p).last <= read.today,
          maxMarks: p.gradeOnly ? null : (ownOutOf(rows.filter((m) => sameUnit(m, unit))) ?? p.maxMarks ?? null),
          gradeOnly: !!p.gradeOnly,
          marked: rows.length,
          takers: taking.size,
        };
      }),
      // A child's results are read by child, so one who changed section keeps them.
      students: children.map((child) => {
        const notTaking = papers.filter((p) => !on(p, child.id)).map((p) => p._id.toString());
        const results = papers.map((p) => {
          const row = on(p, child.id) ? rowOf(p, child.id) : undefined;
          return row && isDone(row) ? { marks: row.absent ? null : row.marks, absent: row.absent, outOf: p.gradeOnly ? null : (row.outOf ?? p.maxMarks ?? null), ...(row.grade ? { grade: row.grade } : {}), ...lineNotes(row) } : null;
        });
        const counted = results.flatMap((r) => (r && r.outOf && (r.absent || r.marks !== null) ? [{ marks: r.marks ?? 0, outOf: r.outOf }] : []));
        const total = counted.reduce((sum, r) => sum + r.marks, 0);
        const outOf = counted.reduce((sum, r) => sum + r.outOf, 0);
        return { ...child, results, total: counted.length === 0 ? null : total, outOf, percent: outOf > 0 ? percentOf(total, outOf) : null, ...(notTaking.length > 0 ? { notTaking } : {}) };
      }),
    };
  }
}
