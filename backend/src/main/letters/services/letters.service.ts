import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { DocumentsService, type SchoolHeaderDto } from "../../documents/services/documents.service";
import { DocumentSettingsService } from "../../documents/services/settings.service";
import { Notify } from "../../notifications/services/events";
import { staffRoleLabel } from "../../staff/constants";
import { StaffMember, type IStaffMember } from "../../staff/models/StaffMember";
import { Teacher, type ITeacher } from "../../staff/models/Teacher";
import { otherSidesWorked, otherSidesWorkedBy } from "../../staff/services/personSides";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Tenant } from "../../tenants/models/Tenant";
import { personOf } from "../../users/services/personOf";
import { LETTER_CODE, type LetterKind } from "../constants";
import { Letter, type ILetter, type ILetterFacts, type LetterPersonType } from "../models/Letter";
import type { CreateLetterInput } from "../schemas/letters.schemas";
import { LetterTemplateService, type SelectedTemplates } from "./letterTemplates.service";
import { formerTeacherIds } from "../../staff/services/formerTeachers";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
const LETTER_NOT_FOUND = () => ApiError.notFound("Letter not found", "LETTER_NOT_FOUND");
const PERSON_NOT_FOUND = () => ApiError.notFound("This person is not in your school.", "PERSON_NOT_FOUND");
const EXISTS = (kind: LetterKind) => ApiError.conflict(`This person already has ${kind === "joining" ? "a joining" : "an experience"} letter. Cancel it first to make a new one.`, "LETTER_EXISTS");

/** A teacher or a staff member, as a letter needs them. A staff member who also teaches is one person: the staff member. */
interface Person {
  type: LetterPersonType;
  id: Types.ObjectId;
  /** Their teacher record: a teacher's own, or that of a staff member who teaches. */
  teacherId: string | null;
  name: string;
  post: string;
  employeeCode: string | null;
  joiningDate: string | null;
  working: boolean;
  alsoTeaches: boolean;
  userId: Types.ObjectId | null;
}

export interface LetterRef {
  id: string;
  number: string;
  issuedOn: string;
}
export interface PersonRow extends Omit<Person, "id" | "userId"> {
  /** "t:<teacher id>" or "s:<staff id>". */
  key: string;
  id: string;
  hasLogin: boolean;
  /** Someone who left here and still works on another board or branch: its names. Their experience letter waits until they leave it too. */
  worksIn: string[];
  joining: LetterRef | null;
  experience: LetterRef | null;
}
export interface MyLetterDto extends LetterRef {
  kind: LetterKind;
}
export interface LetterDto extends MyLetterDto {
  body: string;
  facts: ILetterFacts;
  person: { type: LetterPersonType; id: string; name: string };
  status: "valid" | "cancelled";
  cancelReason: string | null;
  cancelledBy: string | null;
  issuedBy: string;
}
export interface PrintableLetterDto extends LetterDto {
  school: SchoolHeaderDto;
  principalName: string | null;
}

const refOf = (l: Pick<ILetter, "_id" | "number" | "issuedOn">): LetterRef => ({ id: l._id.toString(), number: l.number, issuedOn: dayOf(l.issuedOn) });
const dtoOf = (l: ILetter): LetterDto => ({
  ...refOf(l),
  kind: l.kind,
  body: l.body,
  facts: l.facts,
  person: { type: l.personType, id: l.personId.toString(), name: l.personName },
  status: l.status,
  cancelReason: l.cancelReason,
  cancelledBy: l.cancelledBy?.name ?? null,
  issuedBy: l.issuedBy.name,
});

type TeacherRow = Pick<ITeacher, "_id" | "name" | "designation" | "employeeCode" | "joiningDate" | "isActive" | "userId">;
type StaffRow = Pick<IStaffMember, "_id" | "name" | "role" | "roleOther" | "designation" | "employeeCode" | "joiningDate" | "status" | "userId" | "teacherId">;
const TEACHER_FIELDS = "name designation employeeCode joiningDate isActive userId";
const STAFF_FIELDS = "name role roleOther designation employeeCode joiningDate status userId teacherId";

const teacherPerson = (t: TeacherRow): Person => ({
  type: "teacher",
  id: t._id,
  teacherId: t._id.toString(),
  name: t.name,
  post: t.designation || "Teacher",
  employeeCode: t.employeeCode ?? null,
  joiningDate: t.joiningDate ? dayOf(t.joiningDate) : null,
  working: t.isActive,
  alsoTeaches: false,
  userId: t.userId ?? null,
});
const staffPerson = (s: StaffRow): Person => ({
  type: "staff",
  id: s._id,
  teacherId: s.teacherId ? s.teacherId.toString() : null,
  name: s.name,
  post: s.designation || staffRoleLabel(s.role, s.roleOther),
  employeeCode: s.employeeCode ?? null,
  joiningDate: s.joiningDate ? dayOf(s.joiningDate) : null,
  // "invited" is a person added before logins were made by the school: they work here.
  working: s.status !== "inactive",
  alsoTeaches: !!s.teacherId,
  userId: s.userId ?? null,
});

/** The school's joining and experience letters (docs/letters.md). */
export class LetterService {
  /** The teacher or staff member asked for; a teacher record that belongs to a staff member answers as that staff member. */
  static async person(tenantId: string, type: LetterPersonType, id: string): Promise<Person> {
    const school = asId(tenantId);
    const staff = await StaffMember.findOne({ tenantId: school, ...(type === "staff" ? { _id: asId(id) } : { teacherId: asId(id) }) })
      .select(STAFF_FIELDS)
      .lean();
    if (staff) return staffPerson(staff);
    const teacher = type === "teacher" ? await Teacher.findOne({ _id: asId(id), tenantId: school }).select(TEACHER_FIELDS).lean() : null;
    if (!teacher) throw PERSON_NOT_FOUND();
    return teacherPerson(teacher);
  }

  /** Everyone who works or worked here, once each, with the letters they have; and what a new letter starts from. */
  static async people(tenantId: string): Promise<{ schoolName: string; people: PersonRow[]; templates: SelectedTemplates }> {
    const school = asId(tenantId);
    const [teachers, staff, letters, tenant, templates] = await Promise.all([
      formerTeacherIds(school).then((former) => Teacher.find({ tenantId: school, _id: { $nin: former } }).select(TEACHER_FIELDS).lean()),
      StaffMember.find({ tenantId: school }).select(STAFF_FIELDS).lean(),
      Letter.find({ tenantId: school, status: "valid" }).select("personId kind number issuedOn").lean(),
      Tenant.findById(school).select("name").lean(),
      LetterTemplateService.selected(tenantId),
    ]);
    const onStaff = new Set(staff.flatMap((s) => (s.teacherId ? [s.teacherId.toString()] : [])));
    const has = new Map(letters.map((l) => [`${l.personId.toString()}:${l.kind}`, refOf(l)]));
    const everyone = [...teachers.filter((t) => !onStaff.has(t._id.toString())).map(teacherPerson), ...staff.map(staffPerson)];
    const elsewhere = await otherSidesWorkedBy(tenantId, everyone.flatMap((p) => (!p.working && p.userId ? [p.userId] : [])));
    const people = everyone
      .sort((a, b) => Number(b.working) - Number(a.working) || a.name.localeCompare(b.name))
      .map(({ id, userId, ...p }): PersonRow => {
        const key = id.toString();
        return { ...p, key: `${p.type === "teacher" ? "t" : "s"}:${key}`, id: key, hasLogin: !!userId, worksIn: p.working ? [] : (elsewhere.get(String(userId)) ?? []), joining: has.get(`${key}:joining`) ?? null, experience: has.get(`${key}:experience`) ?? null };
      });
    return { schoolName: tenant?.name ?? "", people, templates };
  }

  /** Makes a letter with the next number of its kind in the running session. A joining letter is told to the person who has a login. */
  static async create(tenantId: string, userId: string, type: LetterPersonType, id: string, input: CreateLetterInput): Promise<PrintableLetterDto> {
    const school = asId(tenantId);
    const person = await LetterService.person(tenantId, type, id);
    if (input.kind === "joining" && !person.working) throw ApiError.conflict(`${person.name} has left the school. Make an experience letter instead.`, "PERSON_LEFT");
    if (input.kind === "experience" && person.working) {
      throw ApiError.conflict(`An experience letter is for a person who has left. Make ${person.name} inactive first.`, "PERSON_STILL_WORKING");
    }
    // One person on two boards or branches leaves the school only when they have left them all (2026-12-29).
    if (input.kind === "experience" && person.userId) {
      const still = await otherSidesWorked(tenantId, person.userId);
      if (still.length) throw ApiError.conflict(`${person.name} still works in ${still.map((s) => s.label).join(", ")}. Make them inactive there first.`, "PERSON_STILL_WORKING");
    }
    const year = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("name").lean();
    if (!year) throw ApiError.conflict("Set up the school's academic year first", "NO_ACADEMIC_YEAR");
    const one = { tenantId: school, personId: person.id, kind: input.kind, status: "valid" as const };
    if (await Letter.exists(one)) throw EXISTS(input.kind);

    const joining = input.kind === "joining";
    const facts: ILetterFacts = {
      post: input.post,
      employeeCode: person.employeeCode,
      joiningDate: input.joiningDate,
      lastDay: joining ? null : input.lastDay,
      salary: joining ? input.salary : null,
      probation: joining ? input.probation : null,
      timing: joining ? input.timing : null,
    };
    const by = await personOf(userId);
    for (let attempt = 0; attempt < 6; attempt++) {
      const last = await Letter.findOne({ tenantId: school, academicYearId: year._id, kind: input.kind }).sort({ seq: -1 }).select("seq").lean();
      const seq = (last?.seq ?? 0) + 1;
      try {
        const made = await Letter.create({
          tenantId: school,
          academicYearId: year._id,
          kind: input.kind,
          seq,
          number: `${LETTER_CODE[input.kind]}/${year.name}/${String(seq).padStart(4, "0")}`,
          personType: person.type,
          personId: person.id,
          personName: person.name,
          issuedOn: toDate(todayInIndia()),
          body: input.body,
          facts,
          issuedBy: by,
        });
        const letter = await LetterService.printable(school, made.toObject());
        if (joining && person.userId) Notify.letterSent(tenantId, userId, { userId: person.userId.toString(), schoolName: letter.school.name });
        return letter;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
        // The same person's letter made at the same moment, or only the number taken (then the next one is tried).
        if (await Letter.exists(one)) throw EXISTS(input.kind);
      }
    }
    throw ApiError.conflict("Many letters were made at once. Please try again.", "LETTER_BUSY");
  }

  /** A letter with what its page prints around it: the school's header and the principal's name (Documents > grading settings). */
  private static async printable(school: Types.ObjectId, letter: ILetter): Promise<PrintableLetterDto> {
    const [header, settings] = await Promise.all([DocumentsService.header(school), DocumentSettingsService.get(school)]);
    return { ...dtoOf(letter), school: header, principalName: settings.principalName };
  }

  static async exists(tenantId: string, id: string): Promise<void> {
    if (!(await Letter.exists({ _id: asId(id), tenantId: asId(tenantId) }))) throw LETTER_NOT_FOUND();
  }

  static async get(tenantId: string, id: string): Promise<PrintableLetterDto> {
    const school = asId(tenantId);
    const letter = await Letter.findOne({ _id: asId(id), tenantId: school }).lean();
    if (!letter) throw LETTER_NOT_FOUND();
    return LetterService.printable(school, letter);
  }

  /** The number stays on record, marked cancelled; a new letter can then be made. */
  static async cancel(tenantId: string, userId: string, id: string, reason: string): Promise<PrintableLetterDto> {
    const school = asId(tenantId);
    const claimed = await Letter.findOneAndUpdate({ _id: asId(id), tenantId: school, status: "valid" }, { $set: { status: "cancelled", cancelReason: reason, cancelledBy: await personOf(userId) } }, { new: true }).lean();
    if (!claimed) {
      await LetterService.exists(tenantId, id);
      throw ApiError.conflict("This letter is already cancelled.", "LETTER_CANCELLED");
    }
    return LetterService.printable(school, claimed);
  }

  /** The records of the signed-in person in this school (a teacher, a staff member, or both). */
  private static async recordsOf(school: Types.ObjectId, userId: string): Promise<Types.ObjectId[]> {
    const teachers = await Teacher.find({ tenantId: school, userId: asId(userId) }).select("_id").lean();
    const staff = await StaffMember.find({ tenantId: school, $or: [{ userId: asId(userId) }, { teacherId: { $in: teachers.map((t) => t._id) } }] }).select("teacherId").lean();
    return [...teachers.map((t) => t._id), ...staff.flatMap((s) => (s.teacherId ? [s._id, s.teacherId] : [s._id]))];
  }

  static async mine(tenantId: string, userId: string): Promise<{ items: MyLetterDto[] }> {
    const school = asId(tenantId);
    const ids = await LetterService.recordsOf(school, userId);
    const letters = ids.length ? await Letter.find({ tenantId: school, personId: { $in: ids }, status: "valid" }).sort({ issuedOn: -1, createdAt: -1 }).select("kind number issuedOn").lean() : [];
    return { items: letters.map((l) => ({ id: l._id.toString(), kind: l.kind, number: l.number, issuedOn: dayOf(l.issuedOn) })) };
  }

  static async getMine(tenantId: string, userId: string, id: string): Promise<PrintableLetterDto> {
    const school = asId(tenantId);
    const letter = await Letter.findOne({ _id: asId(id), tenantId: school, personId: { $in: await LetterService.recordsOf(school, userId) }, status: "valid" }).lean();
    if (!letter) throw LETTER_NOT_FOUND();
    return LetterService.printable(school, letter);
  }
}
