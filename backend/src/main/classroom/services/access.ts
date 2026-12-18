import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { indiaNow } from "../../../utils/clock";
import { AttendanceCover } from "../../timetable/models/AttendanceCover";
import { Substitution } from "../../timetable/models/Substitution";
import { Timetable } from "../../timetable/models/Timetable";
import { resolveUnit } from "../../timetable/services/unit";
import { classPostsOf } from "../../permissions/services/classPosts";
import { PermissionService } from "../../permissions/services/permission.service";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Teacher } from "../../staff/models/Teacher";
import { describeUnits } from "../../staff/services/classTeacher.service";
import { Allotment } from "../../subjects/models/Allotment";
import { Subject } from "../../subjects/models/Subject";

/** A class with no sections, or one section of a class. */
export interface Unit {
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
}

export const RUNNER_ROLES: readonly string[] = ["school_admin", "principal"];
/** Who calls a service: their login, and (read by requirePermission) which permissions work for them on the whole school. */
export interface Caller {
  userId: string;
  role: string;
  schoolPermissions?: readonly string[];
  /** Every permission this login has (read by requirePermission), for a screen that tells the caller what they may do. */
  permissions?: readonly string[];
}

/**
 * Whether a caller works on every class of the school: the people who run it, and any staff the school gave the permission (a receptionist
 * who sees attendance). A teacher is held to their own classes, unless they are also on the staff and their role's list has one of `keys`
 * (a Coordinator who takes a class and may see every class's attendance: 2026-11-26). A parent never reaches these routes.
 */
export const worksOnAllClasses = (caller: Pick<Caller, "role" | "schoolPermissions">, ...keys: string[]) =>
  (caller.role !== "teacher" && caller.role !== "parent" && caller.role !== "student") || (caller.role === "teacher" && keys.some((k) => caller.schoolPermissions?.includes(k)));
export const sameUnit = (a: { classId: Types.ObjectId | string | null; sectionId: Types.ObjectId | string | null }, b: { classId: Types.ObjectId | string | null; sectionId: Types.ObjectId | string | null }) =>
  String(a.classId) === String(b.classId) && String(a.sectionId ?? "") === String(b.sectionId ?? "");

export const NOT_THEIR_SUBJECT = () => ApiError.forbidden("Only this subject's teacher or the school writes it.", "NOT_THEIR_SUBJECT");

export const NO_ACCESS = () => ApiError.forbidden("This is not one of your classes.", "NOT_YOUR_CLASS");

/** The filter of one class or section of the school. */
export const unitFilter = (tenantId: string, unit: { classId: string; sectionId: string | null }) => ({
  tenantId: new Types.ObjectId(tenantId),
  classId: new Types.ObjectId(unit.classId),
  sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null,
});

/**
 * Who may do what in a class: the people who run the school everything; a teacher reads a class they are the class teacher of or teach a
 * subject in. `subjects`: the ones whose class work, homework, chapters and exam marks the caller writes — the school every one (`all`), a
 * teacher only the ones they teach there; the class teacher only reads the others' (2026-12-10, owner: "class teacher bas dekh sakta hai",
 * "exam marks mein bhi sirf subject teacher hi bhare").
 * `schoolKeys`: the permissions that let a teacher who is also on the staff work on every class here (exams.manage for the exams).
 * `date`: the day of the class work being read or written; a teacher given a period of that one day may write that subject for it.
 */
export async function accessTo(tenantId: string, caller: Caller, unit: Awaited<ReturnType<typeof resolveUnit>>, schoolKeys: readonly string[] = [], date?: string) {
  const school = new Types.ObjectId(tenantId);
  const allotments = await Allotment.find({ ...unitFilter(tenantId, unit), academicYearId: unit.yearId }).select("subjectId teacherId").lean();
  if (worksOnAllClasses(caller, ...schoolKeys)) return { all: true, subjects: new Set(allotments.map((a) => a.subjectId.toString())), allotments, school };
  const teacher = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
  if (!teacher) throw NO_ACCESS();
  const isClassTeacher = (await classTeacherUnits(tenantId, teacher._id)).some((u) => sameUnit(u, unit));
  // The subjects the class's list gives them, and the ones the published timetable puts them on (a lesson that names them).
  const named = (await timetableTeaching(tenantId, teacher._id)).filter((u) => sameUnit(u, unit)).map((u) => u.subjectId.toString());
  const forTheDay = date
    ? (await Substitution.find({ ...unitFilter(tenantId, unit), date, planned: true, substituteTeacherId: teacher._id }).select("subjectId").lean()).map((s) => s.subjectId.toString())
    : [];
  const own = [...new Set([...allotments.filter((a) => a.teacherId?.equals(teacher._id)).map((a) => a.subjectId.toString()), ...named, ...forTheDay])];
  if (!isClassTeacher && own.length === 0) throw NO_ACCESS();
  return { all: false, subjects: new Set(own), allotments, school };
}

export const TEST_TEACHER_ONLY = () => ApiError.forbidden("Only the teacher of this subject sets a class test and enters its marks.", "NOT_THEIR_SUBJECT");

/**
 * The subjects the caller themselves teach in a class (or section), by the class's list or the published timetable (2026-12-09, owner: "test to subject
 * teacher hi banati hai"). The class teacher's other subjects and the school are not in it: they read a class test, they do not set it or mark it.
 */
export async function ownSubjects(tenantId: string, caller: Caller, unit: Awaited<ReturnType<typeof resolveUnit>>): Promise<Set<string>> {
  if (caller.role !== "teacher") return new Set();
  const teacher = await teacherOfUser(tenantId, caller.userId);
  if (!teacher) return new Set();
  const allotments = await Allotment.find({ ...unitFilter(tenantId, unit), academicYearId: unit.yearId, teacherId: teacher._id }).select("subjectId").lean();
  const named = (await timetableTeaching(tenantId, teacher._id)).filter((u) => sameUnit(u, unit)).map((u) => u.subjectId.toString());
  return new Set([...allotments.map((a) => a.subjectId.toString()), ...named]);
}

/** The teacher whose login this is (a teacher who left has no say), or null. */
export async function teacherOfUser(tenantId: string, userId: string) {
  return Teacher.findOne({ tenantId: new Types.ObjectId(tenantId), userId: new Types.ObjectId(userId), isActive: true }).select("name").lean();
}

/** The classes (or sections) this teacher is the class teacher of, this year. */
export async function classTeacherUnits(tenantId: string, teacherId: Types.ObjectId): Promise<Unit[]> {
  const yearId = await AcademicYearService.activeYearId(tenantId);
  if (!yearId) return [];
  const rows = await ClassTeacher.find({ tenantId: new Types.ObjectId(tenantId), academicYearId: yearId, teacherId }).select("classId sectionId").lean();
  return rows.map((r) => ({ classId: r.classId, sectionId: r.sectionId ?? null }));
}

/** The classes (or sections) this teacher is the helper teacher of, this year (Pre-Primary: they take its attendance too). */
export async function helperUnits(tenantId: string, teacherId: Types.ObjectId): Promise<Unit[]> {
  const yearId = await AcademicYearService.activeYearId(tenantId);
  if (!yearId) return [];
  const rows = await ClassTeacher.find({ tenantId: new Types.ObjectId(tenantId), academicYearId: yearId, helperTeacherId: teacherId }).select("classId sectionId").lean();
  return rows.map((r) => ({ classId: r.classId, sectionId: r.sectionId ?? null }));
}

/** The classes (or sections) where the post this teacher holds there may do `key`, by the school's list for that post. */
export async function unitsAllowing(tenantId: string, teacherId: Types.ObjectId, key: string): Promise<Unit[]> {
  const posts = await classPostsOf(tenantId, teacherId);
  if (posts.length === 0) return [];
  const lists = await PermissionService.postKeys(tenantId);
  return posts.filter((p) => lists[p.post].includes(key)).map(({ classId, sectionId }) => ({ classId, sectionId }));
}

/**
 * The subjects a published timetable puts this teacher on (2026-12-09, owner: "My subjects mein wo subject dikhe jo mere hon"): a lesson that names
 * them makes the subject theirs in that class, as the class's subject list (the Allotment) does with its usual teacher. A school fills the timetable
 * and often never sets the usual teacher; a draft timetable gives nothing. Any week's lessons count.
 */
export async function timetableTeaching(tenantId: string, teacherId: Types.ObjectId): Promise<(Unit & { subjectId: Types.ObjectId })[]> {
  const yearId = await AcademicYearService.activeYearId(tenantId);
  if (!yearId) return [];
  const school = new Types.ObjectId(tenantId);
  const named = await Timetable.find({ tenantId: school, academicYearId: yearId, "cells.lessons.teacherId": teacherId }).select("classId sectionId cells").lean();
  if (named.length === 0) return [];
  // Whether a class is published is its week 1 document's word (the other weeks only hold lessons).
  const published = await Timetable.find({ tenantId: school, academicYearId: yearId, week: 1, status: "published", classId: { $in: named.map((t) => t.classId) } }).select("classId sectionId").lean();
  const open = (t: { classId: Types.ObjectId; sectionId?: Types.ObjectId | null }) => published.some((p) => sameUnit({ classId: p.classId, sectionId: p.sectionId ?? null }, { classId: t.classId, sectionId: t.sectionId ?? null }));
  const found = new Map<string, Unit & { subjectId: Types.ObjectId }>();
  for (const t of named.filter(open)) {
    for (const cell of t.cells) {
      for (const lesson of cell.lessons) {
        if (!lesson.teacherId?.equals(teacherId)) continue;
        found.set(`${t.classId}:${t.sectionId ?? ""}:${lesson.subjectId}`, { classId: t.classId, sectionId: t.sectionId ?? null, subjectId: lesson.subjectId });
      }
    }
  }
  return [...found.values()];
}

/** The subjects of classes (or sections) this teacher teaches, this year: the ones the class's list gives them and the ones the published timetable puts them on. */
export async function teachingUnits(tenantId: string, teacherId: Types.ObjectId): Promise<(Unit & { subjectId: Types.ObjectId })[]> {
  const yearId = await AcademicYearService.activeYearId(tenantId);
  if (!yearId) return [];
  const rows = await Allotment.find({ tenantId: new Types.ObjectId(tenantId), academicYearId: yearId, teacherId }).select("classId sectionId subjectId").lean();
  const found = new Map<string, Unit & { subjectId: Types.ObjectId }>();
  for (const r of [...rows.map((r) => ({ classId: r.classId, sectionId: r.sectionId ?? null, subjectId: r.subjectId })), ...(await timetableTeaching(tenantId, teacherId))]) {
    found.set(`${r.classId}:${r.sectionId ?? ""}:${r.subjectId}`, r);
  }
  return [...found.values()];
}

/** Whether this teacher teaches this subject in this class (or section), by the class's list or the published timetable. */
export const teachesIn = (teaching: readonly (Unit & { subjectId: Types.ObjectId })[], unit: { classId: Types.ObjectId | string; sectionId: Types.ObjectId | string | null }, subjectId: Types.ObjectId | string) =>
  teaching.some((t) => sameUnit(t, unit) && t.subjectId.toString() === subjectId.toString());

/** The classes whose attendance this teacher was given for today (its class teacher is away; 2026-11-24). */
export async function coveredToday(tenantId: string, teacherId: Types.ObjectId): Promise<Unit[]> {
  const rows = await AttendanceCover.find({ tenantId: new Types.ObjectId(tenantId), coverTeacherId: teacherId, date: indiaNow().date }).select("classId sectionId").lean();
  return rows.map((r) => ({ classId: r.classId, sectionId: r.sectionId ?? null }));
}

/**
 * A teacher's own classes (their home, docs/parent-teacher-flow.md): the ones they are the class teacher of and the ones they teach a
 * subject in, each with those subjects, in the school's class order. A class whose attendance they were given for today (its class teacher is
 * away) is there too, with `coversToday`.
 */
export async function myClasses(tenantId: string, teacherId: Types.ObjectId) {
  const [heads, teaching, covers, helps, sees, marks, posts] = await Promise.all([
    classTeacherUnits(tenantId, teacherId),
    teachingUnits(tenantId, teacherId),
    coveredToday(tenantId, teacherId),
    helperUnits(tenantId, teacherId),
    unitsAllowing(tenantId, teacherId, "attendance.view"),
    unitsAllowing(tenantId, teacherId, "attendance.mark"),
    classPostsOf(tenantId, teacherId),
  ]);
  /** The classes whose week is kept the Mother teacher way and this teacher is that Mother teacher. */
  const mothers = posts.filter((p) => p.post === "mother_teacher");
  /** What the post here no longer gives (Permissions); nothing to say when it takes the attendance, or when it holds no post. */
  const withheld = (unit: Unit, holdsPost: boolean) =>
    !holdsPost || marks.some((u) => sameUnit(u, unit)) ? {} : { attendance: sees.some((u) => sameUnit(u, unit)) ? ("see" as const) : ("none" as const) };
  const keyOf = (u: Unit) => `${u.classId.toString()}:${u.sectionId?.toString() ?? ""}`;
  const units = new Map<string, { unit: Unit; isClassTeacher: boolean; isHelper?: boolean; coversToday: boolean; subjectIds: Types.ObjectId[] }>();
  for (const u of heads) units.set(keyOf(u), { unit: u, isClassTeacher: true, coversToday: false, subjectIds: [] });
  for (const t of teaching) {
    const entry = units.get(keyOf(t)) ?? { unit: { classId: t.classId, sectionId: t.sectionId }, isClassTeacher: false, coversToday: false, subjectIds: [] };
    entry.subjectIds.push(t.subjectId);
    units.set(keyOf(t), entry);
  }
  for (const c of covers) {
    const entry = units.get(keyOf(c)) ?? { unit: c, isClassTeacher: false, coversToday: false, subjectIds: [] };
    entry.coversToday = true;
    units.set(keyOf(c), entry);
  }
  for (const h of helps) {
    const entry = units.get(keyOf(h)) ?? { unit: h, isClassTeacher: false, coversToday: false, subjectIds: [] };
    entry.isHelper = true;
    units.set(keyOf(h), entry);
  }
  if (units.size === 0) return [];
  const school = new Types.ObjectId(tenantId);
  const yearId = (await AcademicYearService.activeYearId(tenantId)) ?? new Types.ObjectId();
  const [described, subjects] = await Promise.all([
    // In the school's class order (a class or section that is gone is left out).
    describeUnits(tenantId, [...units.values()].map((e) => ({ classId: e.unit.classId, sectionId: e.unit.sectionId, academicYearId: yearId, entry: e }))),
    Subject.find({ tenantId: school, _id: { $in: [...units.values()].flatMap((e) => e.subjectIds) } }).select("name").lean(),
  ]);
  const subjectName = new Map(subjects.map((s) => [s._id.toString(), s.name]));
  return described.map((d) => ({
    classId: d.ref.classId,
    sectionId: d.ref.sectionId,
    label: d.ref.label,
    isClassTeacher: d.entry.isClassTeacher,
    ...(mothers.some((u) => sameUnit(u, d.entry.unit)) ? { isMotherTeacher: true } : {}),
    coversToday: d.entry.coversToday,
    ...(d.entry.isHelper ? { isHelper: true } : {}),
    ...withheld(d.entry.unit, d.entry.isClassTeacher || !!d.entry.isHelper),
    subjects: d.entry.subjectIds.map((id) => ({ id: id.toString(), name: subjectName.get(id.toString()) ?? "A subject" })).sort((a, b) => a.name.localeCompare(b.name)),
  }));
}
