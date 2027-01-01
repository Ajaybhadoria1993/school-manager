import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { ClassTest, DiaryEntry } from "../../classroom/models/ClassWork";
import { DiaryFile } from "../../classroom/models/DiaryFile";
import { HOMEWORK_CLOSED, diaryOpenOn, halfGiven } from "../../classroom/services/diaryRules";
import { resultText } from "../../exams/models/markLog";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Exam } from "../../exams/models/Exam";
import { ExamChapters } from "../../exams/models/ExamChapters";
import { ExamMark } from "../../exams/models/ExamMark";
import { ExamPaper } from "../../exams/models/ExamPaper";
import { ExamRelease } from "../../exams/models/ExamRelease";
import { PAPER_OVER, heldPapers } from "../../exams/services/held";
import { PersonDocument } from "../../staff/models/PersonDocument";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { STAFF_DOCUMENTS, TEACHER_DOCUMENTS } from "../../staff/services/personDocument.service";
import { Student } from "../../students/models/Student";
import { StudentFile } from "../../students/models/StudentFile";
import { currentClassNameOf } from "../../students/services/classNames";
import { fullName } from "../../students/services/shared";
import { StudentFileService } from "../../students/services/studentFile.service";
import { Subject } from "../../subjects/models/Subject";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { resolveUnit, shownName } from "../../timetable/services/unit";
import { diaryLink } from "../../notifications/services/events";
import type { ChangeTarget } from "./changeRequest.service";

export interface About {
  title: string;
  detail: string | null;
}

const asId = (id: string) => new Types.ObjectId(id);
const NOT_FOUND = () => ApiError.notFound("There is nothing like this to change", "REQUEST_TARGET_NOT_FOUND");
/** Nothing was given yet: it can simply be given, no request is needed. */
const NOTHING_GIVEN = () => ApiError.conflict("Nothing was given here yet: you can give it without a request.", "NOTHING_TO_CHANGE");

/** "aadhaarCard:back" → the key and the side. */
export const sideOfPart = (part: string): { key: string; back: boolean } => (part.endsWith(":back") ? { key: part.slice(0, -5), back: true } : { key: part, back: false });
const sideText = (back: boolean) => (back ? " (back side)" : "");
const day = (d: Date) => d.toISOString().slice(0, 10);
/** The homework of a day that is over is not changed even with a request, so none is sent. */
async function homeworkStillOpen(tenantId: string, at: { classId: Types.ObjectId; date: Date }) {
  if (!(await diaryOpenOn(tenantId, day(at.date)))(at.classId.toString())) throw HOMEWORK_CLOSED();
}

/** The person of a teacher or staff record of this school (any of its sides). */
async function personOf(tenantId: string, recordId: string) {
  const id = asId(recordId);
  // One side at a time: a query on a school's records names one school.
  for (const side of await recordsOfSchool(asId(tenantId))) {
    const teacher = await Teacher.findOne({ tenantId: side, _id: id }).select("name userId").lean();
    if (teacher) return { side, name: teacher.name, login: teacher.userId?.toString() ?? null, ownerType: "teacher" as const };
    const member = await StaffMember.findOne({ tenantId: side, _id: id }).select("name userId").lean();
    if (member) return { side, name: member.name, login: member.userId?.toString() ?? null, ownerType: "staff" as const };
  }
  throw NOT_FOUND();
}

/**
 * What a request is about, in words the admin understands (who, what, which class...), checking that the thing is this school's and that
 * something was given (a request to change nothing is refused). `asksNew`: the request says the old and the new marks itself.
 */
export async function describe(tenantId: string, target: ChangeTarget, asksNew = false): Promise<About> {
  if (!Types.ObjectId.isValid(target.targetId)) throw NOT_FOUND();
  const school = asId(tenantId);
  const id = asId(target.targetId);

  switch (target.kind) {
    case "student_document": {
      const { key, back } = sideOfPart(target.part);
      const student = await Student.findOne({ tenantId: school, _id: id }).select("firstName lastName admissionNumber").lean();
      if (!student) throw NOT_FOUND();
      const kind = (await StudentFileService.list(tenantId)).items.find((k) => k.key === key);
      if (!kind) throw NOT_FOUND();
      if (!(await StudentFile.exists({ tenantId: school, studentId: id, key, side: back ? "back" : { $ne: "back" } }))) throw NOTHING_GIVEN();
      const className = await currentClassNameOf(school, target.targetId);
      return { title: `${kind.label}${sideText(back)} of ${fullName(student)}`, detail: `Student · ${className ?? "No class"} · Adm. no. ${student.admissionNumber}` };
    }
    case "person_document": {
      const { key, back } = sideOfPart(target.part);
      const person = await personOf(tenantId, target.targetId);
      const kind = [...TEACHER_DOCUMENTS, ...STAFF_DOCUMENTS].find((d) => d.key === key);
      if (!kind) throw NOT_FOUND();
      if (!(await PersonDocument.exists({ tenantId: person.side, ownerId: id, key, side: back ? "back" : { $ne: "back" } }))) throw NOTHING_GIVEN();
      return { title: `${kind.label}${sideText(back)} of ${person.name}`, detail: person.ownerType === "teacher" ? "Teacher" : "Staff" };
    }
    case "diary_photo": {
      const photo = await DiaryFile.findOne({ tenantId: school, _id: id }).select("classId sectionId subjectId date part").lean();
      if (!photo) throw NOT_FOUND();
      if (photo.part === "homework") await homeworkStillOpen(tenantId, photo);
      const [subject, unit] = await Promise.all([
        Subject.findOne({ tenantId: school, _id: photo.subjectId }).select("name").lean(),
        resolveUnit(tenantId, photo.classId.toString(), photo.sectionId ? photo.sectionId.toString() : null).catch(() => null),
      ]);
      const part = photo.part === "homework" ? "Homework" : "Class work";
      return { title: `${part} photo of ${subject?.name ?? "a subject"}`, detail: `${unit ? await shownName(tenantId, unit) : "A class"} · ${day(photo.date)}` };
    }
    case "diary_entry": {
      const half = target.part === "taught" || target.part === "homework" ? target.part : null;
      const entry = await DiaryEntry.findOne({ tenantId: school, _id: id }).lean();
      if (!entry || !half) throw NOT_FOUND();
      if (!halfGiven(entry, half)) throw NOTHING_GIVEN();
      if (half === "homework") await homeworkStillOpen(tenantId, entry);
      const [subject, unit] = await Promise.all([
        Subject.findOne({ tenantId: school, _id: entry.subjectId }).select("name").lean(),
        resolveUnit(tenantId, entry.classId.toString(), entry.sectionId ? entry.sectionId.toString() : null).catch(() => null),
      ]);
      const words = entry[half].length > 120 ? `${entry[half].slice(0, 119)}…` : entry[half];
      return {
        title: `${half === "homework" ? "Homework" : "Class work"} of ${subject?.name ?? "a subject"}`,
        detail: [unit ? await shownName(tenantId, unit) : "A class", day(entry.date), words].filter(Boolean).join(" · "),
      };
    }
    case "test_marks": {
      if (!Types.ObjectId.isValid(target.part)) throw NOT_FOUND();
      const test = await ClassTest.findOne({ tenantId: school, _id: id }).lean();
      if (!test) throw NOT_FOUND();
      const given = resultText(test.marks.find((m) => m.studentId.toString() === target.part), test.maxMarks);
      if (!given) throw NOTHING_GIVEN();
      const [student, subject, unit] = await Promise.all([
        Student.findOne({ tenantId: school, _id: asId(target.part) }).select("firstName lastName admissionNumber").lean(),
        Subject.findOne({ tenantId: school, _id: test.subjectId }).select("name").lean(),
        resolveUnit(tenantId, test.classId.toString(), test.sectionId ? test.sectionId.toString() : null).catch(() => null),
      ]);
      return {
        title: `Marks of ${student ? fullName(student) : "a student"} in the class test of ${subject?.name ?? "a subject"}`,
        detail: `${unit ? await shownName(tenantId, unit) : "A class"} · ${day(test.date)} · Adm. no. ${student?.admissionNumber ?? "-"}${asksNew ? "" : ` · Entered: ${given}`}`,
      };
    }
    case "marks": {
      if (!Types.ObjectId.isValid(target.part)) throw NOT_FOUND();
      const paper = await ExamPaper.findOne({ tenantId: school, _id: id }).select("examId subjectId maxMarks").lean();
      if (!paper) throw NOT_FOUND();
      const mark = await ExamMark.findOne({ tenantId: school, paperId: id, studentId: asId(target.part) }).lean();
      if (!mark) throw NOTHING_GIVEN();
      const [student, exam, subject, unit, sent] = await Promise.all([
        Student.findOne({ tenantId: school, _id: mark.studentId }).select("firstName lastName admissionNumber").lean(),
        Exam.findOne({ tenantId: school, _id: paper.examId }).select("name").lean(),
        Subject.findOne({ tenantId: school, _id: paper.subjectId }).select("name").lean(),
        resolveUnit(tenantId, mark.classId.toString(), mark.sectionId ? mark.sectionId.toString() : null).catch(() => null),
        ExamRelease.exists({ tenantId: school, examId: paper.examId, studentId: mark.studentId, withdrawnAt: null }),
      ]);
      const outOf = mark.outOf ?? paper.maxMarks;
      const given = resultText(mark, outOf) ?? "-";
      return {
        title: `Marks of ${student ? fullName(student) : "a student"} in ${exam?.name ?? "an exam"}, ${subject?.name ?? "a subject"}`,
        detail: `${unit ? await shownName(tenantId, unit) : "A class"} · Adm. no. ${student?.admissionNumber ?? "-"}${asksNew ? "" : ` · Entered: ${given}`}${sent ? " · Already sent to the parents" : ""}`,
      };
    }
    case "exam_chapters": {
      const chapters = target.part === "chapters" ? await ExamChapters.findOne({ tenantId: school, _id: id }).lean() : null;
      if (!chapters?.approved) throw NOT_FOUND();
      // A paper that is over is not changed any more, so there is nothing to ask for (exams/services/held.ts).
      const paper = await ExamPaper.findOne({ tenantId: school, _id: chapters.paperId }).select("date classIds").lean();
      if (paper && (await heldPapers(school, [paper])).size > 0) throw PAPER_OVER();
      const [exam, subject, unit] = await Promise.all([
        Exam.findOne({ tenantId: school, _id: chapters.examId }).select("name").lean(),
        Subject.findOne({ tenantId: school, _id: chapters.subjectId }).select("name").lean(),
        SchoolClass.findOne({ tenantId: school, _id: chapters.classId }).select("name").lean(),
      ]);
      const words = chapters.approved.text.length > 120 ? `${chapters.approved.text.slice(0, 119)}…` : chapters.approved.text;
      return {
        title: `Syllabus of ${subject?.name ?? "a subject"} in ${exam?.name ?? "an exam"}`,
        detail: [unit?.name ?? "A class", words || "Photos only"].join(" · "),
      };
    }
    // Not locked any more (2026-12-29): whoever may write them changes them any time.
    case "person_resume":
    case "inquiry_resume":
    case "subject_target":
      throw ApiError.conflict("You can change this yourself: no request is needed.", "NO_REQUEST_NEEDED");
  }
}

/**
 * Where the person who asked makes the change (2026-12-30): the bell of an answered request opens it, on the website and in the app. Null for a
 * thing that is gone, or that is not locked any more.
 */
export async function pageOf(tenantId: string, { kind, targetId, askedBy }: Pick<ChangeTarget, "kind" | "targetId"> & { askedBy: string }): Promise<string | null> {
  const where = { tenantId: asId(tenantId), _id: asId(targetId) };
  switch (kind) {
    case "student_document":
      return `/school/students/${targetId}`;
    case "person_document": {
      const person = await personOf(tenantId, targetId);
      if (person.login === askedBy) return "/my-documents";
      return person.ownerType === "teacher" ? `/teachers/${targetId}` : `/staff?documents=${targetId}`;
    }
    case "diary_photo":
    case "diary_entry": {
      const given = kind === "diary_photo" ? await DiaryFile.findOne(where).select("date").lean() : await DiaryEntry.findOne(where).select("date").lean();
      return given ? diaryLink(day(given.date)) : null;
    }
    case "test_marks":
      return `/class-tests/${targetId}`;
    case "marks":
      return "/my-results";
    case "exam_chapters":
      return "/my-exams?tab=mine";
    default:
      return null;
  }
}
