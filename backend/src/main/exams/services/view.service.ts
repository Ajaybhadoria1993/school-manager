import { Types } from "mongoose";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { accessTo, teacherOfUser } from "../../classroom/services/access";
import { childrenOf } from "../../classroom/services/children";
import type { Caller } from "../../classroom/services/leave.service";
import { ParentService } from "../../parents/services/parent.service";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { placesOf } from "../../students/services/shared";
import { Subject } from "../../subjects/models/Subject";
import { onPaper, takersOf } from "../../subjects/services/choices";
import { resolveUnit, shownName } from "../../timetable/services/unit";
import { minutesToClock } from "../../timetable/time";
import { Exam, type IExam } from "../models/Exam";
import { ExamChapters } from "../models/ExamChapters";
import { chapterFileInfos, pickFiles, type ChapterFileInfo } from "./chapterFiles";

type Chapters = Map<string, { text: string; files: ChapterFileInfo[] }>;
import { ExamMark } from "../models/ExamMark";
import { ExamPaper, type IExamPaper } from "../models/ExamPaper";
import { ExamRoom } from "../models/ExamRoom";
import type { ChildExamsQuery, ClassExamsQuery } from "../schemas/exams.schemas";
import { isInAudience } from "./audience";
import { examWeekOf, weekOf, type ExamWeekDto } from "./days";
import { mayEnterMarks } from "./markers";
import { roomFor } from "./seating.service";
import { EXAMS_SCHOOL_WIDE, asId, reportTimeOf, toDay, toExamDto, type ExamDto } from "./dto";
import { dayOffNames } from "./holidays";
import { sortExams } from "./status";
import { LIVE, inactiveExamIds } from "./live";
import { isDone } from "./marksRules";
import { otherDaysOf, spanOf, type OtherDayDto } from "./paperParts";
import { publishedForChild } from "./published";

/** What a paper is, as a class's teacher or a child's parent reads it. */
interface PaperBase {
  id: string;
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  endTime: string;
  /** The time to come by for it, or null when the exam gives none. */
  reportTime: string | null;
  durationMinutes: number;
  topic: string | null;
  /** The chapters of the paper accepted for this class (written by its subject teacher, docs/exams.md > Chapters of a paper), or null. */
  chapters: string | null;
  /** The accepted photos of that syllabus. */
  chapterFiles: ChapterFileInfo[];
  maxMarks: number | null;
  /** Given as a grade, not in marks; left out when it is in marks. */
  gradeOnly?: true;
  /** The oral or the practical of it that is held on another day, or at its own time (2027-01-01); left out when there is none. */
  otherDays?: OtherDayDto[];
}

export interface ClassPaperDto extends PaperBase {
  /** The paper's day has come: marks can be entered. */
  held: boolean;
  canWrite: boolean;
  /** Children of this class (section) with a result in it, and how many children it has. */
  marked: number;
  children: number;
  /** The holiday that is on its day now (declared after the paper was set), or null. */
  holiday: string | null;
}
export interface ClassExamDto extends ExamDto {
  papers: ClassPaperDto[];
}

export interface ChildPaperDto extends PaperBase {
  /** `grade`: the grade the teacher gave instead of marks (2026-12-20), shown in place of the number. `parts`: the lines the paper was split into (Written / Oral / Rhymes), as the teacher gave them (2026-12-23). */
  result: { marks: number | null; absent: boolean; percent: number | null; grade?: string; parts?: { name: string; max: number | null; marks: number | null; grade: string | null; /** Away for this line only. */ absent?: boolean }[] } | null;
}
export interface ChildExamDto extends ExamDto {
  papers: ChildPaperDto[];
  /** The class teacher published this exam's results for the child's class (2026-12-17): until then the child has no result and no total here, and no report card. */
  published: boolean;
  /** The marks of the papers with a result (an absent one is 0), out of what those papers are out of; null when there is none. */
  summary: { marks: number; outOf: number; percent: number; papers: number } | null;
  /** Where the child sits for it (2026-11-27): their roll number in their class and the room that holds it; null for a child with no class this year. */
  seat: { rollNumber: number | null; room: string | null } | null;
}

/** The exams a class reads: the ones for it (the whole school, its department, the class itself), and any other that has a paper for it. */
const forClass = (exams: IExam[], klass: { _id: Types.ObjectId; departmentId: Types.ObjectId | null } | null, withPapers: Set<string>) =>
  exams.filter((e) => withPapers.has(e._id.toString()) || (klass !== null && isInAudience(e, klass)));

const percentOf = (marks: number, max: number) => Math.round((marks / max) * 100);

async function subjectNames(school: Types.ObjectId, ids: Types.ObjectId[]) {
  const subjects = await Subject.find({ tenantId: school, _id: { $in: ids } }).select("name").lean();
  return new Map(subjects.map((s) => [s._id.toString(), s.name]));
}

/** The accepted chapters of these papers for one class, with their photos, by paper. */
async function chaptersFor(school: Types.ObjectId, paperIds: Types.ObjectId[], classId: string | null): Promise<Chapters> {
  if (!classId || paperIds.length === 0) return new Map();
  const rows = await ExamChapters.find({ tenantId: school, paperId: { $in: paperIds }, classId: asId(classId), approved: { $ne: null } }).select("paperId approved.text approved.files").lean();
  const photos = await chapterFileInfos(school, rows.flatMap((r) => r.approved!.files ?? []));
  return new Map(rows.map((r) => [r.paperId.toString(), { text: r.approved!.text, files: pickFiles(photos, r.approved!.files) }]));
}

const baseOf = (p: IExamPaper, names: Map<string, string>, reportBefore: Map<string, number | null>, chapters: Chapters): PaperBase => ({
  id: p._id.toString(),
  subject: { id: p.subjectId.toString(), name: names.get(p.subjectId.toString()) ?? "A subject" },
  date: toDay(p.date),
  startTime: minutesToClock(p.start),
  endTime: minutesToClock(p.start + p.duration),
  reportTime: reportTimeOf(p.start, reportBefore.get(p.examId.toString())),
  durationMinutes: p.duration,
  topic: p.topic ?? null,
  chapters: chapters.get(p._id.toString())?.text ?? null,
  chapterFiles: chapters.get(p._id.toString())?.files ?? [],
  maxMarks: p.maxMarks ?? null,
  ...(p.gradeOnly ? { gradeOnly: true as const } : {}),
  ...otherDaysOf(p),
});

const byTime = (a: PaperBase, b: PaperBase) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.subject.name.localeCompare(b.subject.name);

const reportBeforeOf = (exams: IExam[]) => new Map(exams.map((e) => [e._id.toString(), e.reportBefore ?? null]));

/** Every exam of the year as a list item, with the papers of one reader (a class, a child) under it. Exams that are on come first. */
function examsWith<P extends PaperBase>(exams: IExam[], papers: Map<string, P[]>, today: string): (ExamDto & { papers: P[] })[] {
  return sortExams(
    exams.map((e) => {
      const list = (papers.get(e._id.toString()) ?? []).sort(byTime);
      // Seen by one class (or child), an exam has that many papers and, if any, that one class.
      return { ...toExamDto(e, list.length > 0 ? { papers: list.length, classes: new Set(["this class"]) } : undefined, today), papers: list };
    })
  );
}

const groupByExam = <T extends { examId: Types.ObjectId }, P>(papers: T[], make: (p: T) => P) => {
  const map = new Map<string, P[]>();
  for (const p of papers) map.set(p.examId.toString(), [...(map.get(p.examId.toString()) ?? []), make(p)]);
  return map;
};

/** The exams of a class (section) for the people who teach it and the people who run the school, and the exam days of its week. */
export class ClassExamsService {
  static async get(tenantId: string, caller: Caller, query: ClassExamsQuery): Promise<{ label: string; items: ClassExamDto[]; week: ExamWeekDto }> {
    const unit = await resolveUnit(tenantId, query.classId, query.sectionId === "none" ? null : query.sectionId);
    const access = await accessTo(tenantId, caller, unit, EXAMS_SCHOOL_WIDE);
    const mayMark = mayEnterMarks(caller);
    // A paper that names its own teacher is that teacher's to mark (an oral, a practical).
    const me = caller.role === "teacher" ? ((await teacherOfUser(tenantId, caller.userId))?._id ?? null) : null;
    const school = asId(tenantId);
    const place = { classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null };
    const [allExams, papers, children, written, klass] = await Promise.all([
      Exam.find({ ...LIVE, tenantId: school, academicYearId: unit.yearId }).lean(),
      ExamPaper.find({ ...LIVE, tenantId: school, academicYearId: unit.yearId, classIds: place.classId, examId: { $nin: await inactiveExamIds(school) } }).lean(),
      childrenOf(tenantId, unit),
      ExamMark.find({ tenantId: school, academicYearId: unit.yearId, ...place }).select("paperId studentId absent marks outOf").lean(),
      SchoolClass.findOne({ tenantId: school, _id: place.classId }).select("departmentId").lean(),
    ]);
    // An exam for other classes (a department's, some classes') is not this class's (2026-11-26).
    const exams = forClass(allExams, klass, new Set(papers.map((p) => p.examId.toString())));
    const [names, holidays, chapters] = await Promise.all([
      subjectNames(school, papers.map((p) => p.subjectId)),
      dayOffNames(tenantId, papers.map((p) => ({ date: toDay(p.date), classIds: [unit.classId] }))),
      chaptersFor(school, papers.map((p) => p._id), unit.classId),
    ]);
    // Each paper counts the children who take its subject, and the results written for them.
    const takers = await takersOf(school, unit.yearId, [...children.map((c) => c.id), ...written.map((m) => m.studentId)]);
    const rowOf = new Map(written.map((m) => [`${m.paperId.toString()}:${m.studentId.toString()}`, m]));
    const countsOf = (p: IExamPaper) => {
      const subjectId = p.subjectId.toString();
      const paperId = p._id.toString();
      return {
        marked: written.filter((m) => m.paperId.equals(p._id) && isDone(m) && onPaper(takers, m.studentId.toString(), subjectId, m)).length,
        children: children.filter((c) => onPaper(takers, c.id, subjectId, rowOf.get(`${paperId}:${c.id}`))).length,
      };
    };
    // This class's sheet may be out of something else than the paper (2026-12-04).
    const offOf = new Map(papers.map((p, i) => [p._id.toString(), holidays[i]]));
    const ownBy = new Map<string, number>();
    for (const m of written) if (m.outOf) ownBy.set(m.paperId.toString(), Math.max(m.outOf, ownBy.get(m.paperId.toString()) ?? 0));
    const before = reportBeforeOf(allExams);
    const today = todayInIndia();
    const items = examsWith<ClassPaperDto>(
      exams,
      groupByExam(papers, (p) => ({
        ...baseOf(p, names, before, chapters),
        maxMarks: ownBy.get(p._id.toString()) ?? p.maxMarks ?? null,
        held: spanOf(p).first <= today,
        canWrite: mayMark && (access.all || access.subjects.has(p.subjectId.toString()) || (me !== null && !!p.teacherId && p.teacherId.equals(me))),
        ...countsOf(p),
        holiday: offOf.get(p._id.toString()) ?? null,
      })),
      today
    );
    return { label: await shownName(tenantId, unit), items, week: await examWeekOf(tenantId, unit.yearId, unit.classId, query.date ?? today) };
  }
}

/** The exams of one child for their parent: the papers of the child's class, the child's own results, and the exam days of the week. */
export class ChildExamsService {
  static async get(tenantId: string, userId: string, studentId: string, query: ChildExamsQuery): Promise<{ items: ChildExamDto[]; week: ExamWeekDto }> {
    const { student } = await ParentService.childOf(tenantId, userId, studentId);
    const school = asId(tenantId);
    const today = todayInIndia();
    const yearId = await AcademicYearService.activeYearId(school);
    if (!yearId) return { items: [], week: { ...weekOf(query.date ?? today), days: [] } };
    const place = (await placesOf(school, yearId, [student._id])).get(student._id.toString());
    // The child's results stay theirs when they change class: their marked papers are read whatever class they are in now.
    const results = await ExamMark.find({ tenantId: school, academicYearId: yearId, studentId: student._id }).lean();
    const resultOf = new Map(results.map((r) => [r.paperId.toString(), r]));
    // A parent sees their child's marks only for an exam published for the class (section) the child sits in, or was marked in (2026-12-17), and each result
    // only when the class it was written in is published (2026-12-18).
    const published = await publishedForChild(school, yearId, place, results, student._id);
    // Only the papers of the subjects the child takes (and any they were given marks in).
    const takers = await takersOf(school, yearId, [student._id]);
    const theirs = (p: Pick<IExamPaper, "_id" | "subjectId">) => onPaper(takers, student._id.toString(), p.subjectId.toString(), resultOf.get(p._id.toString()));
    const [allExams, everyPaper, klass] = await Promise.all([
      Exam.find({ ...LIVE, tenantId: school, academicYearId: yearId }).lean(),
      ExamPaper.find({
        ...LIVE,
        tenantId: school,
        academicYearId: yearId,
        examId: { $nin: await inactiveExamIds(school) },
        $or: [...(place ? [{ classIds: asId(place.classId) }] : []), { _id: { $in: results.map((r) => r.paperId) } }],
      }).lean(),
      place ? SchoolClass.findOne({ tenantId: school, _id: asId(place.classId) }).select("departmentId").lean() : null,
    ]);
    const papers = everyPaper.filter(theirs);
    // Only the exams of the child's class (2026-11-26), and any other the child has a paper or a result in.
    const exams = forClass(allExams, klass, new Set(papers.map((p) => p.examId.toString())));
    const [names, rooms, chapters] = await Promise.all([
      subjectNames(school, papers.map((p) => p.subjectId)),
      place ? ExamRoom.find({ tenantId: school, examId: { $in: exams.map((e) => e._id) }, classId: asId(place.classId) }).lean() : [],
      chaptersFor(school, papers.map((p) => p._id), place?.classId ?? null),
    ]);
    // Where the child sits for each exam: their roll number, and the room whose run holds it (2026-11-27).
    const seatOf = (examId: string) =>
      place ? { rollNumber: place.rollNumber ?? null, room: roomFor(rooms.filter((r) => r.examId.toString() === examId), { classId: place.classId, sectionId: place.sectionId }, place.rollNumber ?? null) } : null;
    const items = examsWith<ChildPaperDto>(
      exams,
      groupByExam(papers, (p) => {
        const written = resultOf.get(p._id.toString());
        const mine = written && isDone(written) && published.shows(written) ? written : undefined;
        // A grade is out of nothing and in no total.
        const max = p.gradeOnly ? null : (mine?.outOf ?? p.maxMarks ?? null);
        return {
          ...baseOf(p, names, reportBeforeOf(allExams), chapters),
          maxMarks: max,
          result: mine ? { marks: mine.absent ? null : mine.marks, absent: mine.absent, percent: !mine.absent && mine.marks !== null && max ? percentOf(mine.marks, max) : null, ...(mine.grade ? { grade: mine.grade } : {}), ...(!mine.absent && mine.parts && mine.parts.length > 0 ? { parts: mine.parts.map((x) => ({ name: x.name, max: x.max ?? null, marks: x.marks ?? null, grade: x.grade ?? null, ...(x.absent ? { absent: true } : {}) })) } : {}) } : null,
        };
      }),
      today
    ).map((e) => {
      const counted = e.papers.filter((p) => p.result && (p.result.absent || p.result.marks !== null) && p.maxMarks);
      const marks = counted.reduce((sum, p) => sum + (p.result!.marks ?? 0), 0);
      const outOf = counted.reduce((sum, p) => sum + p.maxMarks!, 0);
      return { ...e, published: published.exams.has(e.id), summary: counted.length === 0 ? null : { marks, outOf, percent: percentOf(marks, outOf), papers: counted.length }, seat: seatOf(e.id) };
    });
    const week = place ? await examWeekOf(tenantId, yearId, place.classId, query.date ?? today, theirs) : { ...weekOf(query.date ?? today), days: [] };
    return { items, week };
  }
}
