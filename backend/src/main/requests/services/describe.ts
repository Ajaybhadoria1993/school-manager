import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { DiaryFile } from "../../classroom/models/DiaryFile";
import { SubjectTarget } from "../../classroom/models/SubjectTarget";
import { Exam } from "../../exams/models/Exam";
import { ExamMark } from "../../exams/models/ExamMark";
import { ExamPaper } from "../../exams/models/ExamPaper";
import { PersonInquiry } from "../../inquiries/models/PersonInquiry";
import { TeacherResume } from "../../profile/models/TeacherResume";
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

/** The person of a teacher or staff record of this school (any of its sides). */
async function personOf(tenantId: string, recordId: string) {
  const id = asId(recordId);
  // One side at a time: a query on a school's records names one school.
  for (const side of await recordsOfSchool(asId(tenantId))) {
    const teacher = await Teacher.findOne({ tenantId: side, _id: id }).select("name").lean();
    if (teacher) return { side, name: teacher.name, ownerType: "teacher" as const };
    const member = await StaffMember.findOne({ tenantId: side, _id: id }).select("name").lean();
    if (member) return { side, name: member.name, ownerType: "staff" as const };
  }
  throw NOT_FOUND();
}

/**
 * What a request is about, in words the admin understands (who, what, which class...), checking that the thing is this school's and that
 * something was given (a request to change nothing is refused).
 */
export async function describe(tenantId: string, target: ChangeTarget): Promise<About> {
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
    case "person_resume": {
      const person = await personOf(tenantId, target.targetId);
      if (!(await TeacherResume.exists({ tenantId: person.side, teacherId: id }))) throw NOTHING_GIVEN();
      return { title: `Resume of ${person.name}`, detail: "Teacher" };
    }
    case "inquiry_resume": {
      const person = await PersonInquiry.findOne({ tenantId: school, _id: id }).select("name kind mobile resume").lean();
      if (!person) throw NOT_FOUND();
      if (!person.resume) throw NOTHING_GIVEN();
      const kind = person.kind === "teacher" ? "Teacher" : person.kind === "staff" ? "Staff" : "Other";
      return { title: `Resume of ${person.name}`, detail: `Inquiry · ${kind} · ${person.mobile}` };
    }
    case "diary_photo": {
      const photo = await DiaryFile.findOne({ tenantId: school, _id: id }).select("classId sectionId subjectId date part").lean();
      if (!photo) throw NOT_FOUND();
      const [subject, unit] = await Promise.all([
        Subject.findOne({ tenantId: school, _id: photo.subjectId }).select("name").lean(),
        resolveUnit(tenantId, photo.classId.toString(), photo.sectionId ? photo.sectionId.toString() : null).catch(() => null),
      ]);
      const part = photo.part === "homework" ? "Homework" : "Class work";
      return { title: `${part} photo of ${subject?.name ?? "a subject"}`, detail: `${unit ? await shownName(tenantId, unit) : "A class"} · ${day(photo.date)}` };
    }
    case "marks": {
      if (!Types.ObjectId.isValid(target.part)) throw NOT_FOUND();
      const paper = await ExamPaper.findOne({ tenantId: school, _id: id }).select("examId subjectId maxMarks").lean();
      if (!paper) throw NOT_FOUND();
      const mark = await ExamMark.findOne({ tenantId: school, paperId: id, studentId: asId(target.part) }).lean();
      if (!mark) throw NOTHING_GIVEN();
      const [student, exam, subject, unit] = await Promise.all([
        Student.findOne({ tenantId: school, _id: mark.studentId }).select("firstName lastName admissionNumber").lean(),
        Exam.findOne({ tenantId: school, _id: paper.examId }).select("name").lean(),
        Subject.findOne({ tenantId: school, _id: paper.subjectId }).select("name").lean(),
        resolveUnit(tenantId, mark.classId.toString(), mark.sectionId ? mark.sectionId.toString() : null).catch(() => null),
      ]);
      const outOf = mark.outOf ?? paper.maxMarks;
      const given = mark.absent ? "Absent" : mark.grade ? `Grade ${mark.grade}` : `${mark.marks}${outOf ? ` / ${outOf}` : ""}`;
      return {
        title: `Marks of ${student ? fullName(student) : "a student"} in ${exam?.name ?? "an exam"}, ${subject?.name ?? "a subject"}`,
        detail: `${unit ? await shownName(tenantId, unit) : "A class"} · Adm. no. ${student?.admissionNumber ?? "-"} · Entered: ${given}`,
      };
    }
    case "exam_chapters":
      // Exam chapters need no approval: they are written on the Exams page (exams chapters.service).
      throw ApiError.conflict("Write the chapters on the Exams page.", "SEND_FROM_EXAMS");
    case "subject_target": {
      const target = await SubjectTarget.findOne({ tenantId: school, _id: id }).select("classId sectionId subjectId lines").lean();
      if (!target) throw NOT_FOUND();
      if (target.lines.length === 0) throw NOTHING_GIVEN();
      const [subject, unit] = await Promise.all([
        Subject.findOne({ tenantId: school, _id: target.subjectId }).select("name").lean(),
        resolveUnit(tenantId, target.classId.toString(), target.sectionId ? target.sectionId.toString() : null).catch(() => null),
      ]);
      const lines = target.lines.length === 1 ? "1 target" : `${target.lines.length} targets`;
      return { title: `Targets of ${subject?.name ?? "a subject"}`, detail: `${unit ? await shownName(tenantId, unit) : "A class"} · ${lines}` };
    }
  }
}
