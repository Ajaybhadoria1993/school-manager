import { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { StaffMember } from "../../staff/models/StaffMember";
import { PersonDocument } from "../../staff/models/PersonDocument";
import { Teacher } from "../../staff/models/Teacher";
import { STAFF_DOCUMENTS, TEACHER_DOCUMENTS } from "../../staff/services/personDocument.service";
import { staffRoleLabel } from "../../staff/constants";
import { classNumber } from "../../students/classNumber";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { StudentFile } from "../../students/models/StudentFile";
import { StudentFileService } from "../../students/services/studentFile.service";
import { sectionedName } from "../../timetable/services/unit";
import type { DocumentStatusQuery } from "../schemas/documents.schemas";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

export interface PersonStatus {
  id: string;
  name: string;
  /** The class and section of a student; the post of a teacher or a staff member. */
  sub: string;
  /** How many of the papers asked of them have come, and how many are asked. */
  received: number;
  asked: number;
  /** The papers still to come, by name. */
  missing: string[];
}

export interface StatusPage {
  items: PersonStatus[];
  total: number;
  hasMore: boolean;
  /** For the tabs, over everyone the search and class pick: everyone, those with every paper, those with something to come. */
  counts: { all: number; complete: number; missing: number };
}

const sortByName = (a: PersonStatus, b: PersonStatus) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });

/** Filters, counts and cuts one page out of everyone (a school's people are a few thousand at most). */
function page(people: PersonStatus[], query: DocumentStatusQuery): StatusPage {
  const word = (query.search ?? "").trim().toLowerCase();
  const found = word ? people.filter((p) => p.name.toLowerCase().includes(word)) : people;
  const missing = found.filter((p) => p.missing.length > 0);
  const counts = { all: found.length, complete: found.length - missing.length, missing: missing.length };
  const shown = (query.show === "missing" ? missing : query.show === "complete" ? found.filter((p) => p.missing.length === 0) : found).sort(sortByName);
  const from = (query.page - 1) * query.limit;
  return { items: shown.slice(from, from + query.limit), total: shown.length, hasMore: from + query.limit < shown.length, counts };
}

/**
 * Whose papers have come and whose have not (2026-12-06, the receptionist's desk): one list for the students, one for the teachers and one
 * for the staff. A student is asked what the school's document list asks of them (students' StudentFileService.asked); a teacher or a staff
 * member the joining papers of personDocument.service. Nothing is compulsory: this only says what is still to come.
 */
export class DocumentStatusService {
  static async students(tenantId: string, query: DocumentStatusQuery): Promise<StatusPage> {
    const school = asId(tenantId);
    const year = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("_id").lean();
    if (!year) return page([], query);
    const places = await Enrolment.find({ tenantId: school, academicYearId: year._id, status: "active", ...(query.classId ? { classId: asId(query.classId) } : {}) })
      .select("studentId classId sectionId")
      .lean();
    const studentIds = places.map((p) => p.studentId);
    const [{ items: kinds }, students, files, classes, sections] = await Promise.all([
      StudentFileService.list(tenantId),
      Student.find({ tenantId: school, _id: { $in: studentIds }, status: "active" }).select("firstName lastName category").lean(),
      StudentFile.find({ tenantId: school, studentId: { $in: studentIds } }).select("studentId key").lean(),
      SchoolClass.find({ tenantId: school }).select("name").lean(),
      Section.find({ tenantId: school, academicYearId: year._id }).select("classId name").lean(),
    ]);
    const given = new Map<string, Set<string>>();
    for (const f of files) given.set(String(f.studentId), (given.get(String(f.studentId)) ?? new Set()).add(f.key));
    const className = new Map(classes.map((c) => [String(c._id), c.name]));
    const sectionName = new Map(sections.map((s) => [String(s._id), s.name]));
    const sectionCount = new Map<string, number>();
    for (const s of sections) sectionCount.set(String(s.classId), (sectionCount.get(String(s.classId)) ?? 0) + 1);
    const placeOf = new Map(places.map((p) => [String(p.studentId), p]));

    const people: PersonStatus[] = students.map((student) => {
      const place = placeOf.get(String(student._id));
      const name = place ? (className.get(String(place.classId)) ?? "") : "";
      const section = place?.sectionId ? (sectionName.get(String(place.sectionId)) ?? null) : null;
      const have = given.get(String(student._id)) ?? new Set<string>();
      const asked = kinds.filter((kind) => StudentFileService.asked(kind, student, !!name && classNumber(name) !== null));
      const missing = asked.filter((kind) => !have.has(kind.key)).map((kind) => kind.label);
      return {
        id: String(student._id),
        name: `${student.firstName} ${student.lastName}`.trim(),
        sub: place ? sectionedName(name, section, sectionCount.get(String(place.classId)) ?? 0) : "",
        received: asked.length - missing.length,
        asked: asked.length,
        missing,
      };
    });
    return page(people, query);
  }

  /** `kinds` is the list of papers asked; `keys` the papers each record has, by the record's id. */
  private static status(id: string, name: string, sub: string, kinds: { key: string; label: string }[], have: Set<string>): PersonStatus {
    const missing = kinds.filter((k) => !have.has(k.key)).map((k) => k.label);
    return { id, name, sub, received: kinds.length - missing.length, asked: kinds.length, missing };
  }

  private static async keysOf(school: Types.ObjectId, ownerType: "teacher" | "staff", ids: Types.ObjectId[]): Promise<Map<string, Set<string>>> {
    const rows = await PersonDocument.find({ tenantId: school, ownerType, ownerId: { $in: ids } }).select("ownerId key").lean();
    const byOwner = new Map<string, Set<string>>();
    for (const row of rows) byOwner.set(String(row.ownerId), (byOwner.get(String(row.ownerId)) ?? new Set()).add(row.key));
    return byOwner;
  }

  static async teachers(tenantId: string, query: DocumentStatusQuery): Promise<StatusPage> {
    const school = asId(tenantId);
    const teachers = await Teacher.find({ tenantId: school, isActive: true }).select("name designation").lean();
    const have = await DocumentStatusService.keysOf(school, "teacher", teachers.map((t) => t._id));
    return page(
      teachers.map((t) => DocumentStatusService.status(String(t._id), t.name, t.designation ?? "", TEACHER_DOCUMENTS, have.get(String(t._id)) ?? new Set())),
      query
    );
  }

  static async staff(tenantId: string, query: DocumentStatusQuery): Promise<StatusPage> {
    const school = asId(tenantId);
    const members = await StaffMember.find({ tenantId: school, status: { $ne: "inactive" } }).select("name role roleOther alsoTeacher teacherId").lean();
    const teacherIds = members.flatMap((m) => (m.alsoTeacher && m.teacherId ? [m.teacherId] : []));
    const [own, theirTeacher] = await Promise.all([
      DocumentStatusService.keysOf(school, "staff", members.map((m) => m._id)),
      teacherIds.length ? DocumentStatusService.keysOf(school, "teacher", teacherIds) : new Map<string, Set<string>>(),
    ]);
    return page(
      members.map((m) => {
        // Someone who also teaches is asked the teacher's papers, and the same papers count on either record (as the profile does).
        const have = new Set([...(own.get(String(m._id)) ?? []), ...(m.teacherId ? (theirTeacher.get(String(m.teacherId)) ?? []) : [])]);
        return DocumentStatusService.status(String(m._id), m.name, staffRoleLabel(m.role, m.roleOther), m.alsoTeacher ? TEACHER_DOCUMENTS : STAFF_DOCUMENTS, have);
      }),
      query
    );
  }
}
