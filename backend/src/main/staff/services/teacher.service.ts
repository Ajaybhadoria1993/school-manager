import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { TeacherMediumService } from "./teacherMedium.service";
import { PersonPhotoService } from "../../profile/services/personPhoto.service";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { isDuplicateKey } from "../../academics/services/shared";
import { Allotment } from "../../subjects/models/Allotment";
import { Subject } from "../../subjects/models/Subject";
import { openYearIds } from "../../subjects/services/subject.service";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { BASE_WEEK, Timetable } from "../../timetable/models/Timetable";
import { LEADER_ROLES, MAX_TEACHERS, type EmploymentType } from "../constants";
import { StaffMember } from "../models/StaffMember";
import { Teacher, type ITeacher } from "../models/Teacher";
import { User } from "../../users/models/User";
import { LoginInviteService, type LoginInviteDelivery } from "../../auth/services/loginInvite.service";
import { NEEDS_EMAIL_MESSAGE, type CreateTeacherInput, type GiveLoginInput, type ListTeachersQuery, type UpdateTeacherInput } from "../schemas/staff.schemas";
import { assertMaySwitch, Leaders, type Actor } from "./leaders.service";
import { formerTeacherIds } from "./formerTeachers";
import { assertOneSchool, freeLeftEmail } from "./oneSchool";
import { ClassTeacherService, describeUnits, type UnitRefDto } from "./classTeacher.service";
import { TeacherLeaving } from "./teacherLeaving.service";
import { TeacherLogin, type TeacherLoginDto } from "./teacherLogin.service";
import { TeacherSettingsService } from "./teacherSettings.service";

/** What a teacher has been given in the running (and the next) year: in how many sections, and how many periods a week. */
export interface TeacherLoad {
  sections: number;
  periodsAllotted: number;
}

/** One class or section and the subjects this teacher teaches there, for the Teacher list. */
export interface TeacherAssignmentSummary {
  academicYear: { id: string; name: string };
  classId: string;
  sectionId: string | null;
  label: string;
  subjectNames: string[];
}

export interface TeacherDto {
  id: string;
  name: string;
  mobile: string | null;
  email: string | null;
  employeeCode: string | null;
  subjectIds: string[];
  maxPeriodsPerDay: number | null;
  maxPeriodsPerWeek: number | null;
  offDays: number[];
  isActive: boolean;
  /** Also on the Staff list (only the answer for one teacher says, and only when so): the main admin alone switches them off or on. */
  onStaff?: boolean;
  /** One of the people who run the school (Owner to Vice principal). */
  runsSchool?: boolean;
  /** A staff member who was stopped from teaching (the answer for one teacher says). */
  stoppedTeaching?: boolean;
  load: TeacherLoad;
  gender: "Male" | "Female" | "Other" | null;
  /** "1988-07-14". */
  dateOfBirth: string | null;
  address: { line1: string | null; city: string | null; state: string | null; pincode: string | null };
  designation: string | null;
  qualification: string | null;
  experienceYears: number | null;
  joiningDate: string | null;
  employmentType: EmploymentType | null;
  /** The answers to the school's own fields, by their `c_` key (the screen shows the ones the school has now). */
  custom: Record<string, string | number | boolean>;
  /** null: the teacher has no login. */
  login: TeacherLoginDto | null;
  /** The units they are the class teacher of, this year and the next ("Class 5 - A"). */
  classTeacherOf: string[];
  /** The actual class and subject assignments, so the Teacher list says what they teach instead of only a total. */
  assignments: TeacherAssignmentSummary[];
}

/** A subject of a class that a teacher teaches (their page). */
export interface TeachingDto extends UnitRefDto {
  subjectId: string;
  subjectName: string;
  periodsPerWeek: number;
  /** How many of those periods a lesson of the class's timetable has been placed in (the periods not placed yet are not in anyone's week). */
  placedPeriods: number;
}

/** What a teacher has been given, from their page: the classes they are the class teacher of and the subjects they teach. */
export interface TeacherClassesDto {
  classTeacherOf: UnitRefDto[];
  subjects: TeachingDto[];
  /** Periods the teacher has in some weeks of a class whose subject is another teacher's (2026-12-26, Week 1 to 4 of the Assign class window):
   * the weeks, the most periods in one of them, and whose subject it is. */
  periodsOnly: (UnitRefDto & { subjectId: string; subjectName: string; weeks: number[]; periods: number; mainTeacher: string | null })[];
}

/** The numbers on top of the Teacher page (see TeacherService.summary). */
export interface TeacherSummaryDto {
  teaching: number;
  classTeachers: number;
  withoutClasses: number;
  left: number;
}

/**
 * What the other teachers see of a colleague: who they are and what they take, not their birthday, address or login. (The accountant
 * and the platform team see no teachers at all.)
 */
export type ColleagueDto = Pick<
  TeacherDto,
  "id" | "name" | "mobile" | "email" | "employeeCode" | "subjectIds" | "maxPeriodsPerDay" | "maxPeriodsPerWeek" | "offDays" | "isActive" | "load" | "designation" | "classTeacherOf" | "assignments"
>;

type TeacherLike = Pick<
  ITeacher,
  "_id" | "name" | "mobile" | "email" | "employeeCode" | "subjectIds" | "maxPeriodsPerDay" | "maxPeriodsPerWeek" | "offDays" | "isActive"
> &
  Partial<Pick<ITeacher, "gender" | "dateOfBirth" | "address" | "designation" | "qualification" | "experienceYears" | "joiningDate" | "employmentType" | "custom">>;

const dayOf = (date: Date | null | undefined): string | null => (date ? date.toISOString().slice(0, 10) : null);

export const toTeacherDto = (
  t: TeacherLike,
  load: TeacherLoad = { sections: 0, periodsAllotted: 0 },
  login: TeacherLoginDto | null = null,
  classTeacherOf: string[] = [],
  assignments: TeacherAssignmentSummary[] = []
): TeacherDto => ({
  id: t._id.toString(),
  name: t.name,
  mobile: t.mobile ?? null,
  email: t.email ?? null,
  employeeCode: t.employeeCode ?? null,
  subjectIds: (t.subjectIds ?? []).map((id) => id.toString()),
  maxPeriodsPerDay: t.maxPeriodsPerDay ?? null,
  maxPeriodsPerWeek: t.maxPeriodsPerWeek ?? null,
  offDays: [...(t.offDays ?? [])].sort((a, b) => a - b),
  isActive: t.isActive,
  load,
  gender: t.gender ?? null,
  dateOfBirth: dayOf(t.dateOfBirth),
  address: { line1: t.address?.line1 ?? null, city: t.address?.city ?? null, state: t.address?.state ?? null, pincode: t.address?.pincode ?? null },
  designation: t.designation ?? null,
  qualification: t.qualification ?? null,
  experienceYears: t.experienceYears ?? null,
  joiningDate: dayOf(t.joiningDate),
  employmentType: t.employmentType ?? null,
  custom: { ...(t.custom ?? {}) },
  login,
  classTeacherOf,
  assignments,
});

export const toColleagueDto = (dto: TeacherDto): ColleagueDto => ({
  id: dto.id,
  name: dto.name,
  mobile: dto.mobile,
  email: dto.email,
  employeeCode: dto.employeeCode,
  subjectIds: dto.subjectIds,
  maxPeriodsPerDay: dto.maxPeriodsPerDay,
  maxPeriodsPerWeek: dto.maxPeriodsPerWeek,
  offDays: dto.offDays,
  isActive: dto.isActive,
  load: dto.load,
  designation: dto.designation,
  classTeacherOf: dto.classTeacherOf,
  assignments: dto.assignments,
});

/** A login as the list's Login filter names it. */
const loginState = (login: TeacherLoginDto): "with" | "pending" | "closed" => (!login.isActive ? "closed" : login.pending ? "pending" : "with");

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const NOT_FOUND = () => ApiError.notFound("Teacher not found", "TEACHER_NOT_FOUND");
const LIMIT = () => ApiError.conflict(`A school can have up to ${MAX_TEACHERS} teachers.`, "LIMIT_REACHED");

/** What each teacher has been given this year, by teacher id (a teacher with nothing is absent). */
export async function teacherLoads(tenantId: string): Promise<Map<string, TeacherLoad>> {
  const years = await openYearIds(tenantId);
  if (years.length === 0) return new Map();
  // An allotment is one subject of one section: first brought together by section, so three subjects in a class count it once.
  const rows = await Allotment.aggregate<{ _id: Types.ObjectId; sections: number; periods: number }>([
    { $match: { tenantId: new Types.ObjectId(tenantId), academicYearId: { $in: years }, teacherId: { $ne: null } } },
    { $group: { _id: { teacherId: "$teacherId", classId: "$classId", sectionId: "$sectionId" }, periods: { $sum: "$periodsPerWeek" } } },
    { $group: { _id: "$_id.teacherId", sections: { $sum: 1 }, periods: { $sum: "$periods" } } },
  ]);
  return new Map(rows.map((r) => [r._id.toString(), { sections: r.sections, periodsAllotted: r.periods }]));
}

/** The subjects each teacher was given, grouped by class/section for a concise, useful Teacher list. */
export async function teacherAssignments(tenantId: string, teacherIds?: Types.ObjectId[]): Promise<Map<string, TeacherAssignmentSummary[]>> {
  const years = await openYearIds(tenantId);
  if (years.length === 0) return new Map();
  const school = new Types.ObjectId(tenantId);
  const rows = await Allotment.find({
    tenantId: school,
    academicYearId: { $in: years },
    teacherId: { $ne: null },
    ...(teacherIds ? { teacherId: { $in: teacherIds } } : {}),
  })
    .select("academicYearId classId sectionId subjectId teacherId")
    .lean();
  if (rows.length === 0) return new Map();

  const [subjects, named] = await Promise.all([
    Subject.find({ tenantId: school, _id: { $in: rows.map((row) => row.subjectId) } }).select("name").lean(),
    describeUnits(tenantId, rows),
  ]);
  const subjectName = new Map(subjects.map((subject) => [subject._id.toString(), subject.name]));
  const byTeacher = new Map<string, Map<string, TeacherAssignmentSummary>>();
  // `describeUnits` gives each row itself with its `ref` added (it does not wrap it as `{ row, ref }`).
  for (const row of named) {
    const ref = row.ref;
    if (!row.teacherId) continue;
    const teacherId = row.teacherId.toString();
    const key = `${ref.academicYear.id}:${ref.classId}:${ref.sectionId ?? "-"}`;
    const units = byTeacher.get(teacherId) ?? new Map<string, TeacherAssignmentSummary>();
    const assignment = units.get(key) ?? {
      academicYear: ref.academicYear,
      classId: ref.classId,
      sectionId: ref.sectionId,
      label: ref.label,
      subjectNames: [],
    };
    const name = subjectName.get(row.subjectId.toString());
    if (name && !assignment.subjectNames.includes(name)) assignment.subjectNames.push(name);
    units.set(key, assignment);
    byTeacher.set(teacherId, units);
  }
  return new Map(
    [...byTeacher].map(([teacherId, units]) => [
      teacherId,
      [...units.values()]
        .map((assignment) => ({ ...assignment, subjectNames: assignment.subjectNames.sort((a, b) => a.localeCompare(b)) }))
        .sort((a, b) => a.academicYear.name.localeCompare(b.academicYear.name) || a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" })),
    ])
  );
}

/** The boxes of a change as the Teacher model keeps them (an address part given is set, the others are left alone). */
function detailsOf(input: UpdateTeacherInput): Record<string, unknown> {
  const set: Record<string, unknown> = {};
  if (input.name !== undefined) Object.assign(set, { name: input.name, nameKey: nameKeyOf(input.name) });
  for (const key of ["mobile", "email", "employeeCode", "subjectIds", "maxPeriodsPerDay", "maxPeriodsPerWeek", "offDays", "gender", "dateOfBirth", "designation", "qualification", "experienceYears", "joiningDate", "employmentType"] as const) {
    if (input[key] !== undefined) set[key] = input[key];
  }
  for (const [part, value] of Object.entries(input.address ?? {})) {
    if (value !== undefined) set[`address.${part}`] = value;
  }
  return set;
}

export class TeacherService {
  /** `colleague`: the reader is a teacher, who sees less of each person (see ColleagueDto). */
  /**
   * The school's teachers, filtered by the server (see listTeachersQuerySchema). The search looks at the name, the mobile number, the
   * employee code, the email and the username. `colleague`: the reader is a teacher, who sees less of each person (see ColleagueDto) and
   * cannot look for a login.
   */
  static async list(tenantId: string, query: ListTeachersQuery, colleague = false, contactsOnlyOf?: string): Promise<{ items: (TeacherDto | ColleagueDto)[] }> {
    const school = new Types.ObjectId(tenantId);
    const filter: Record<string, unknown> = { tenantId: school };
    const and: Record<string, unknown>[] = [];
    if (query.status !== "all") filter.isActive = query.status === "active";
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search.trim().toLowerCase().replace(/\s+/g, " ")), "i");
      // Someone who may not see a colleague's number or email cannot search by it either.
      const either: Record<string, unknown>[] = [{ nameKey: pattern }, { employeeCode: pattern }, ...(contactsOnlyOf ? [] : [{ mobile: pattern }, { email: pattern }])];
      if (!colleague) {
        // A teacher who also works on another medium has their login there.
        const users = await User.find({ tenantId: { $in: await recordsOfSchool(school) }, role: "teacher", username: pattern }).select("_id").lean();
        if (users.length > 0) either.push({ userId: { $in: users.map((u) => u._id) } });
      }
      and.push({ $or: either });
    }
    if (query.subjectId) filter.subjectIds = new Types.ObjectId(query.subjectId);
    if (query.designation) filter.designation = query.designation;
    if (query.employmentType) filter.employmentType = query.employmentType;
    if (query.gender) filter.gender = query.gender;
    if (query.classId) {
      const years = await openYearIds(tenantId);
      const [teaching, heading] = await Promise.all([
        years.length === 0 ? Promise.resolve([]) : Allotment.distinct("teacherId", { tenantId: school, academicYearId: { $in: years }, classId: new Types.ObjectId(query.classId), teacherId: { $ne: null } }),
        ClassTeacherService.teacherIds(tenantId, query.classId),
      ]);
      and.push({ _id: { $in: [...teaching, ...heading] } });
    }
    if (query.classTeacher) {
      const heads = await ClassTeacherService.teacherIds(tenantId);
      and.push({ _id: query.classTeacher === "yes" ? { $in: heads } : { $nin: heads } });
    }
    if (!colleague && query.login === "without") filter.userId = null;
    if (!colleague && (query.login === "with" || query.login === "closed" || query.login === "pending")) filter.userId = { $ne: null };
    const former = await formerTeacherIds(tenantId);
    if (former.length > 0) and.push({ _id: { $nin: former } });
    if (and.length > 0) filter.$and = and;

    const [teachers, loads, assignments] = await Promise.all([Teacher.find(filter).lean(), teacherLoads(tenantId), teacherAssignments(tenantId)]);
    const [logins, heads] = await Promise.all([
      colleague ? Promise.resolve(new Map<string, TeacherLoginDto>()) : TeacherLogin.byIds(teachers.flatMap((t) => (t.userId ? [t.userId] : []))),
      ClassTeacherService.labelsByTeacher(tenantId, teachers.map((t) => t._id)),
    ]);
    const items = teachers
      .map((t) =>
        toTeacherDto(
          t,
          loads.get(t._id.toString()),
          t.userId ? (logins.get(t.userId.toString()) ?? null) : null,
          heads.get(t._id.toString()) ?? [],
          assignments.get(t._id.toString()) ?? []
        )
      )
      // A login that works, one whose invitation is still pending, or one that is switched off: told by the login itself.
      .filter((t) => colleague || !query.login || query.login === "without" || (t.login !== null && loginState(t.login) === query.login))
      .sort(byName);
    if (!colleague) {
      if (!query.photos) return { items };
      // The face beside each name (2026-12-27): the photo, else the page draws one of their gender.
      const photos = await PersonPhotoService.manyOf(tenantId, "teacher", teachers.map((t) => t._id));
      return { items: items.map((t) => ({ ...t, photo: photos.get(t.id) ?? null })) };
    }
    const own = contactsOnlyOf ? teachers.find((t) => t.userId?.toString() === contactsOnlyOf)?._id.toString() : undefined;
    const hidden = (dto: ColleagueDto): ColleagueDto => (contactsOnlyOf && dto.id !== own ? { ...dto, mobile: null, email: null } : dto);
    return { items: items.map((t) => hidden(toColleagueDto(t))) };
  }

  /**
   * The numbers on top of the Teacher page: who teaches here now, how many of them are a class teacher, how many were given nothing
   * this year (no subject of a class and no class to look after), and how many have left.
   */
  static async summary(tenantId: string): Promise<TeacherSummaryDto> {
    const [teachers, loads, heads] = await Promise.all([
      formerTeacherIds(tenantId).then((former) => Teacher.find({ tenantId: new Types.ObjectId(tenantId), _id: { $nin: former } }).select("_id isActive").lean()),
      teacherLoads(tenantId),
      ClassTeacherService.teacherIds(tenantId),
    ]);
    const head = new Set(heads.map(String));
    const teaching = teachers.filter((t) => t.isActive).map((t) => t._id.toString());
    return {
      teaching: teaching.length,
      classTeachers: teaching.filter((id) => head.has(id)).length,
      withoutClasses: teaching.filter((id) => !head.has(id) && !loads.has(id)).length,
      left: teachers.length - teaching.length,
    };
  }

  static async get(tenantId: string, id: string): Promise<TeacherDto> {
    const teacher = await Teacher.findOne({ _id: id, tenantId }).lean();
    if (!teacher) throw NOT_FOUND();
    const [loads, logins, heads, assignments, onStaff, stopped] = await Promise.all([
      teacherLoads(tenantId),
      TeacherLogin.byIds(teacher.userId ? [teacher.userId] : []),
      ClassTeacherService.labelsByTeacher(tenantId, [teacher._id]),
      teacherAssignments(tenantId, [teacher._id]),
      StaffMember.findOne({ tenantId, teacherId: teacher._id }).select("role").lean(),
      StaffMember.exists({ tenantId, formerTeacherId: teacher._id }),
    ]);
    const dto = toTeacherDto(
      teacher,
      loads.get(id),
      teacher.userId ? (logins.get(teacher.userId.toString()) ?? null) : null,
      heads.get(id) ?? [],
      assignments.get(id) ?? []
    );
    // Said only when it is so: otherwise the answer is the same as the one for adding them.
    if (stopped) return { ...dto, onStaff: true, stoppedTeaching: true };
    if (!onStaff) return dto;
    return LEADER_ROLES.includes(onStaff.role) ? { ...dto, onStaff: true, runsSchool: true } : { ...dto, onStaff: true };
  }

  /** A teacher who runs the school (a Director who teaches) is changed from above alone, on the Teacher page as on the Staff page. */
  static async assertMayChange(actor: Actor | undefined, tenantId: string, id: string): Promise<void> {
    const member = await StaffMember.findOne({ tenantId, teacherId: id }).lean();
    if (member) await Leaders.assertMayManage(actor, member);
  }

  /** What a teacher has been given this year (and the next): the classes they are the class teacher of, and each subject of a class they teach. */
  static async classes(tenantId: string, id: string): Promise<TeacherClassesDto> {
    if (!(await TeacherService.exists(tenantId, id))) throw NOT_FOUND();
    const years = await openYearIds(tenantId);
    if (years.length === 0) return { classTeacherOf: [], subjects: [], periodsOnly: [] };
    const school = new Types.ObjectId(tenantId);
    const [classTeacherOf, rows] = await Promise.all([
      ClassTeacherService.ofTeacher(tenantId, id),
      Allotment.find({ tenantId: school, academicYearId: { $in: years }, teacherId: new Types.ObjectId(id) }).select("academicYearId classId sectionId subjectId periodsPerWeek").lean(),
    ]);
    const subjects = await Subject.find({ tenantId: school, _id: { $in: rows.map((r) => r.subjectId) } }).select("name").lean();
    const subjectName = new Map(subjects.map((s) => [s._id.toString(), s.name]));
    const named = await describeUnits(tenantId, rows);
    // How many periods of each subject a lesson has been placed in, in the timetable of its class or section.
    const placed = new Map<string, number>();
    if (rows.length > 0) {
      const timetables = await Timetable.find({ tenantId: school, academicYearId: { $in: years }, week: BASE_WEEK, classId: { $in: [...new Set(rows.map((r) => r.classId.toString()))].map((c) => new Types.ObjectId(c)) } })
        .select("academicYearId classId sectionId cells")
        .lean();
      for (const t of timetables) {
        for (const cell of t.cells) {
          for (const lesson of cell.lessons) {
            const key = `${t.academicYearId}:${t.classId}:${t.sectionId ?? "-"}:${lesson.subjectId}`;
            placed.set(key, (placed.get(key) ?? 0) + 1);
          }
        }
      }
    }
    return {
      classTeacherOf,
      periodsOnly: await TeacherService.periodsOnly(tenantId, id, years),
      subjects: named
        .map((r) => ({
          row: r,
          dto: {
            ...r.ref,
            subjectId: r.subjectId.toString(),
            subjectName: subjectName.get(r.subjectId.toString()) ?? "A subject",
            periodsPerWeek: r.periodsPerWeek,
            placedPeriods: placed.get(`${r.academicYearId}:${r.classId}:${r.sectionId ?? "-"}:${r.subjectId}`) ?? 0,
          },
        }))
        // In teaching order (the year, the class's place, the section), then by subject within one unit.
        .sort(
          (a, b) =>
            a.dto.academicYear.name.localeCompare(b.dto.academicYear.name) ||
            a.row.order - b.row.order ||
            a.row.sectionName.localeCompare(b.row.sectionName, undefined, { numeric: true, sensitivity: "base" }) ||
            a.dto.subjectName.localeCompare(b.dto.subjectName)
        )
        .map((x) => x.dto),
    };
  }

  /** The lessons that name the teacher in a class whose subject is someone else's (or nobody's), week by week (a week with no timetable of its own
   * is Week 1's). */
  private static async periodsOnly(tenantId: string, id: string, years: Types.ObjectId[]): Promise<TeacherClassesDto["periodsOnly"]> {
    const school = new Types.ObjectId(tenantId);
    const me = new Types.ObjectId(id);
    const docs = await Timetable.find({ tenantId: school, academicYearId: { $in: years }, "cells.lessons.teacherId": me }).select("academicYearId classId sectionId").lean();
    if (docs.length === 0) return [];
    const units = new Map(docs.map((d) => [`${d.academicYearId}:${d.classId}:${d.sectionId ?? "-"}`, d]));
    const found = new Map<string, { unit: (typeof docs)[number]; subjectId: string; byWeek: Map<number, number> }>();
    for (const [key, u] of units) {
      const all = await Timetable.find({ tenantId: school, academicYearId: u.academicYearId, classId: u.classId, sectionId: u.sectionId ?? null }).select("week cells").lean();
      const base = all.find((d) => d.week !== 2 && d.week !== 3 && d.week !== 4);
      for (const w of [1, 2, 3, 4]) {
        const doc = all.find((d) => d.week === w && w > 1) ?? base;
        for (const cell of doc?.cells ?? []) {
          for (const l of cell.lessons) {
            if (!l.teacherId?.equals(me)) continue;
            const at = `${key}:${l.subjectId}`;
            const row = found.get(at) ?? { unit: u, subjectId: l.subjectId.toString(), byWeek: new Map<number, number>() };
            row.byWeek.set(w, (row.byWeek.get(w) ?? 0) + 1);
            found.set(at, row);
          }
        }
      }
    }
    // Only where the subject is not theirs in the class's list (there it is a row of `subjects` already).
    const lists = await Allotment.find({ tenantId: school, academicYearId: { $in: years }, classId: { $in: [...units.values()].map((u) => u.classId) } }).select("academicYearId classId sectionId subjectId teacherId").lean();
    const mainOf = (r: { unit: (typeof docs)[number]; subjectId: string }) =>
      lists.find((a) => String(a.academicYearId) === String(r.unit.academicYearId) && a.classId.equals(r.unit.classId) && String(a.sectionId ?? "") === String(r.unit.sectionId ?? "") && a.subjectId.toString() === r.subjectId)?.teacherId ?? null;
    const rows = [...found.values()].filter((r) => !mainOf(r)?.equals(me));
    if (rows.length === 0) return [];
    const [subjects, teachers, named] = await Promise.all([
      Subject.find({ tenantId: school, _id: { $in: rows.map((r) => new Types.ObjectId(r.subjectId)) } }).select("name").lean(),
      Teacher.find({ tenantId: school, _id: { $in: rows.map(mainOf).filter((t): t is Types.ObjectId => !!t) } }).select("name").lean(),
      describeUnits(tenantId, rows.map((r) => ({ academicYearId: r.unit.academicYearId, classId: r.unit.classId, sectionId: r.unit.sectionId ?? null, row: r }))),
    ]);
    return named
      .sort((a, b) => a.order - b.order || a.sectionName.localeCompare(b.sectionName, undefined, { numeric: true, sensitivity: "base" }))
      .map((n) => {
        const main = mainOf(n.row);
        return {
          ...n.ref,
          subjectId: n.row.subjectId,
          subjectName: subjects.find((s) => s._id.toString() === n.row.subjectId)?.name ?? "A subject",
          weeks: [...n.row.byWeek.keys()].sort((a, b) => a - b),
          periods: Math.max(...n.row.byWeek.values()),
          mainTeacher: main ? (teachers.find((t) => t._id.equals(main))?.name ?? null) : null,
        };
      });
  }

  /** The teacher who signed in: their own record (found by their login, never by an id they send). */
  static async mine(tenantId: string, userId: string): Promise<TeacherDto> {
    const teacher = await Teacher.findOne({ tenantId, userId }).select("_id").lean();
    if (!teacher) throw ApiError.notFound("Your teacher record was not found. Ask your school.", "TEACHER_NOT_FOUND");
    return TeacherService.get(tenantId, teacher._id.toString());
  }

  /**
   * `options.custom`: how the answers to the school's own fields are held: `admit` (the default: a needed field must be answered, as in Add
   * teacher) or `format` (a bulk upload row: only what it gives is checked).
   */
  static async create(tenantId: string, input: CreateTeacherInput, options: { custom?: "admit" | "format" } = {}): Promise<TeacherDto & { invite?: LoginInviteDelivery }> {
    if ((await Teacher.countDocuments({ tenantId })) >= MAX_TEACHERS) throw LIMIT();
    // The usual details the school needs are held to for a teacher who is added by hand; a bulk upload row is only read.
    if ((options.custom ?? "admit") === "admit") await TeacherSettingsService.checkDetails(tenantId, input, "admit");
    const answers = await TeacherSettingsService.check(tenantId, input.custom, options.custom ?? "admit");
    await TeacherService.assertSubjects(tenantId, input.subjectIds);
    await TeacherService.assertFree(tenantId, input.mobile ?? null, input.employeeCode ?? null, null, input.email ?? null);
    await assertOneSchool(tenantId, { mobile: input.mobile, email: input.email, active: true });
    // Everything that can be checked is checked before anything is made: a refusal leaves nothing behind.
    if (input.giveLogin) {
      await TeacherLogin.assertFree(input.email ?? null, null, tenantId);
      await TeacherMediumService.assertNoLoginElsewhere(tenantId, input.mobile);
    }

    let teacher;
    try {
      teacher = await Teacher.create({
        tenantId,
        name: input.name,
        nameKey: nameKeyOf(input.name),
        mobile: input.mobile ?? null,
        email: input.email ?? null,
        employeeCode: input.employeeCode ?? null,
        subjectIds: input.subjectIds,
        maxPeriodsPerDay: input.maxPeriodsPerDay ?? null,
        maxPeriodsPerWeek: input.maxPeriodsPerWeek ?? null,
        offDays: input.offDays,
        gender: input.gender ?? null,
        dateOfBirth: input.dateOfBirth ?? null,
        address: { line1: null, city: null, state: null, pincode: null, ...input.address },
        designation: input.designation ?? null,
        qualification: input.qualification ?? null,
        experienceYears: input.experienceYears ?? null,
        joiningDate: input.joiningDate ?? null,
        employmentType: input.employmentType ?? null,
        custom: answers.set,
      });
    } catch (err) {
      throw TeacherService.explainDuplicate(err);
    }

    if (!input.giveLogin || !teacher.email) return toTeacherDto(teacher);
    // The login is the teacher's email, Pending until they open the invitation. The unique indexes settle two requests at once: whoever
    // loses undoes the teacher it just made.
    let userId: Types.ObjectId | null = null;
    try {
      userId = await TeacherLogin.createInvited(tenantId, { name: teacher.name, mobile: teacher.mobile, email: teacher.email, isActive: true });
      teacher.userId = userId;
      await Teacher.updateOne({ _id: teacher._id, tenantId }, { $set: { userId } });
    } catch (err) {
      await Teacher.deleteOne({ _id: teacher._id, tenantId });
      if (userId) await TeacherLogin.remove(userId);
      throw err;
    }
    // The teacher and the login are made: an email that does not go out is told to the school (it sends it again), never undone.
    const invite = await LoginInviteService.send(userId);
    return { ...toTeacherDto(teacher, undefined, { username: null, email: teacher.email, isActive: true, pending: true }), invite };
  }

  static async update(tenantId: string, id: string, input: UpdateTeacherInput, actor?: Actor): Promise<TeacherDto & { emptiedPeriods?: number }> {
    const current = await Teacher.findOne({ _id: id, tenantId }).lean();
    if (!current) throw NOT_FOUND();

    // Leaving (2026-11-29): classes and timetable lessons never stop it. What is still theirs is left without a teacher (worked out before anything
    // is written, docs/teachers.md). Giving them to another teacher first is the school's choice (timetable replace).
    // Someone stopped from teaching comes back from the Staff page alone (it gives them the login too).
    if (input.isActive === true && !current.isActive && (await StaffMember.exists({ tenantId, formerTeacherId: current._id }))) {
      throw ApiError.conflict(`${current.name} stopped teaching. Turn on Also a teacher on the Staff page.`, "STOPPED_TEACHING");
    }
    // A teacher who is also on the Staff list is switched off and on by the Staff page's rule (a Director who teaches: by the main admin alone).
    if (input.isActive !== undefined && input.isActive !== current.isActive) {
      const onStaff = await StaffMember.findOne({ tenantId, teacherId: current._id }).select("role userId").lean();
      if (onStaff) await assertMaySwitch(actor, { role: onStaff.role, userId: onStaff.userId ?? current.userId }, "staff.status");
    }
    const leaving = input.isActive === false && current.isActive ? await TeacherLeaving.plan(tenantId, id) : null;
    await TeacherSettingsService.checkDetails(tenantId, input, "change");
    if (input.subjectIds) await TeacherService.assertSubjects(tenantId, input.subjectIds);
    // The login repeats the email: a login that is the email cannot lose it, one whose password is set keeps it, and it must be free before
    // the teacher is changed.
    await TeacherLogin.assertKeepsEmail(current.userId, input.email);
    await TeacherLogin.assertEmailCanChange(current.userId, input.email, current.email);
    await TeacherService.assertFree(tenantId, input.mobile ?? null, input.employeeCode ?? null, id, input.email ?? null);
    const newEmail = input.email !== undefined && (input.email ?? null) !== (current.email ?? null);
    if (current.userId && input.email && newEmail) await TeacherLogin.assertFree(input.email, current.userId);
    await assertOneSchool(
      tenantId,
      { mobile: input.mobile === undefined ? current.mobile : input.mobile, email: input.email === undefined ? current.email : input.email, active: input.isActive ?? current.isActive },
      { mobile: current.mobile, email: current.email, active: current.isActive }
    );

    const changes = detailsOf(input);
    if (input.isActive !== undefined) changes.isActive = input.isActive;
    // The school's own fields: an answer given is set, an empty one (null) clears it.
    const answers = input.custom !== undefined ? await TeacherSettingsService.check(tenantId, input.custom, "change") : null;
    for (const [key, value] of Object.entries(answers?.set ?? {})) changes[`custom.${key}`] = value;
    const cleared = Object.fromEntries((answers?.clear ?? []).map((key) => [`custom.${key}`, ""]));
    if (leaving) await TeacherLeaving.apply(tenantId, leaving);
    let teacher;
    try {
      teacher = await Teacher.findOneAndUpdate({ _id: id, tenantId }, { ...(Object.keys(changes).length > 0 ? { $set: changes } : {}), ...(Object.keys(cleared).length > 0 ? { $unset: cleared } : {}) }, { new: true });
    } catch (err) {
      throw TeacherService.explainDuplicate(err);
    }
    if (!teacher) throw NOT_FOUND();

    if (current.userId) {
      await TeacherLogin.sync(current.userId, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.mobile !== undefined ? { phone: input.mobile } : {}),
        ...(newEmail ? { email: input.email } : {}),
      });
      await TeacherMediumService.mirror(tenantId, current.userId, { name: input.name, mobile: input.mobile, email: input.email });
      if (input.isActive !== undefined) await TeacherMediumService.loginFollows(tenantId, current.userId, input.isActive);
    }
    // A teacher who has left is nobody's class teacher any more (the classes show no class teacher until the school picks one).
    if (input.isActive === false && current.isActive) await ClassTeacherService.release(tenantId, id);
    // A staff member who also teaches (Staff > Add staff) is on and off with their teacher record, on both lists.
    if (input.isActive !== undefined) await StaffMember.updateOne({ tenantId, teacherId: current._id, status: { $ne: "invited" } }, { $set: { status: input.isActive ? "active" : "inactive" } });
    // A staff member who keeps a login of their own beside the teacher record (a principal): it closes and opens with them too (and
    // stays open while they work on another side of the school).
    if (input.isActive !== undefined) {
      const staff = await StaffMember.findOne({ tenantId, teacherId: current._id }).select("userId").lean();
      if (staff?.userId && String(staff.userId) !== String(current.userId ?? "")) await TeacherMediumService.loginFollows(tenantId, staff.userId, input.isActive);
    }
    const dto = await TeacherService.get(tenantId, id);
    return leaving?.emptied ? { ...dto, emptiedPeriods: leaving.emptied } : dto;
  }

  /**
   * Give login access (2026-11-26), from the teacher's page or the list: a teacher with no login (one brought in by a bulk upload) gets one, their
   * email, and the invitation; a login still pending gets the invitation again; a login that works gets a link to choose a new password (an
   * older login with only a username gets an email this way). `email`: the teacher's email when they have none, or another one while the
   * password is not set (it becomes their email and the login's). A teacher who has left gets nothing; a staff member who also teaches gets
   * their login from the Staff page.
   */
  static async giveLogin(tenantId: string, id: string, input: GiveLoginInput): Promise<TeacherDto & { invite: LoginInviteDelivery }> {
    const teacher = await Teacher.findOne({ _id: id, tenantId }).lean();
    if (!teacher) throw NOT_FOUND();
    if (!teacher.isActive) throw ApiError.conflict(`${teacher.name} has left. Bring them back first.`, "TEACHER_HAS_LEFT");
    if (!teacher.userId && (await StaffMember.exists({ tenantId, teacherId: teacher._id }))) {
      throw ApiError.conflict(`${teacher.name} is on the Staff list: give the login from the Staff page.`, "LOGIN_FROM_STAFF");
    }
    const email = input.email ?? teacher.email ?? null;
    if (!email) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "email", message: NEEDS_EMAIL_MESSAGE }]);
    await TeacherLogin.assertEmailCanChange(teacher.userId, input.email, teacher.email);
    const changed = email !== (teacher.email ?? null);
    if (changed) await TeacherService.assertFree(tenantId, null, null, id, email);
    // Somebody back from another school: their login's email went with them there, and is written again.
    const emptied = !!teacher.userId && (await TeacherLogin.hasNoEmail(teacher.userId));
    await assertOneSchool(tenantId, { mobile: teacher.mobile, email, active: true }, { mobile: teacher.mobile, email: teacher.email, active: true });
    if (changed || !teacher.userId || emptied) await TeacherLogin.assertFree(email, teacher.userId ?? null, tenantId);
    if (!teacher.userId) await TeacherMediumService.assertNoLoginElsewhere(tenantId, teacher.mobile);

    let userId = teacher.userId ?? null;
    if (!userId) {
      const made = await TeacherLogin.createInvited(tenantId, { name: teacher.name, mobile: teacher.mobile ?? null, email, isActive: true });
      const linked = await Teacher.updateOne({ _id: id, tenantId, userId: null }, { $set: { userId: made, email } });
      if (linked.modifiedCount === 0) {
        await TeacherLogin.remove(made);
        throw ApiError.conflict(`${teacher.name} already has a login.`, "TEACHER_HAS_LOGIN");
      }
      userId = made;
    } else if (changed || emptied) {
      if (emptied) await freeLeftEmail(tenantId, email);
      await Teacher.updateOne({ _id: id, tenantId }, { $set: { email } });
      // The invitation is sent once, below.
      await TeacherLogin.sync(userId, { email }, { resend: false });
      await TeacherMediumService.mirror(tenantId, userId, { email });
    }
    const invite = await LoginInviteService.send(userId);
    return { ...(await TeacherService.get(tenantId, id)), invite };
  }

  /** The teacher exists in this school (a 404 before anything about the request body is checked). */
  static async exists(tenantId: string, id: string): Promise<boolean> {
    return !!(await Teacher.exists({ _id: id, tenantId }));
  }

  /** Every subject named is a subject of this school. */
  static async assertSubjects(tenantId: string, subjectIds: string[]): Promise<void> {
    if (subjectIds.length === 0) return;
    const found = await Subject.countDocuments({ tenantId, _id: { $in: subjectIds.map((s) => new Types.ObjectId(s)) } });
    if (found !== subjectIds.length) {
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "subjectIds", message: "Choose subjects from your school's list" }]);
    }
  }

  /** The school has room for one more teacher. */
  static async assertRoom(tenantId: string): Promise<void> {
    if ((await Teacher.countDocuments({ tenantId })) >= MAX_TEACHERS) throw LIMIT();
  }

  /**
   * The mobile number, the employee code and the email are not another teacher's. `except` is the teacher being changed. (The email: before
   * 2026-11-26 every teacher had a login, which kept one email to one person; a teacher without a login is held to it too, so giving them
   * one later never meets a colleague with the same email.)
   */
  static async assertFree(tenantId: string, mobile: string | null, code: string | null, except: string | null, email: string | null = null): Promise<void> {
    const other = except ? { _id: { $ne: new Types.ObjectId(except) } } : {};
    if (mobile) {
      const clash = await Teacher.findOne({ tenantId, mobile, ...other }).select("name").lean();
      if (clash) {
        throw ApiError.conflict(`${clash.name} already has this mobile number.`, "TEACHER_MOBILE_EXISTS", [{ path: "mobile", message: `${clash.name} already has this mobile number` }]);
      }
    }
    if (code) {
      const clash = await Teacher.findOne({ tenantId, employeeCode: code, ...other }).select("name").lean();
      if (clash) {
        throw ApiError.conflict(`${clash.name} already has this employee code.`, "TEACHER_CODE_EXISTS", [{ path: "employeeCode", message: `${clash.name} already has this employee code` }]);
      }
    }
    if (email) {
      const clash = await Teacher.findOne({ tenantId, email, ...other }).select("name").lean();
      if (clash) {
        throw ApiError.conflict(`${clash.name} already has this email.`, "TEACHER_EMAIL_EXISTS", [{ path: "email", message: `${clash.name} already has this email` }]);
      }
    }
  }

  /** A duplicate the pre-check could not see (two requests at once), said the same way. */
  private static explainDuplicate(err: unknown): unknown {
    if (!isDuplicateKey(err)) return err;
    const pattern = (err as { keyPattern?: Record<string, unknown> }).keyPattern ?? {};
    return "mobile" in pattern
      ? ApiError.conflict("Another teacher already has this mobile number.", "TEACHER_MOBILE_EXISTS", [{ path: "mobile", message: "Another teacher already has this mobile number" }])
      : ApiError.conflict("Another teacher already has this employee code.", "TEACHER_CODE_EXISTS", [{ path: "employeeCode", message: "Another teacher already has this employee code" }]);
  }
}
