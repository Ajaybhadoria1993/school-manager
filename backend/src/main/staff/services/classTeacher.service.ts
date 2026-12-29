import { Types } from "mongoose";
import { Notify } from "../../notifications/services/events";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { NOT_INACTIVE } from "../../academics/models/status";
import { isDuplicateKey } from "../../academics/services/shared";
import { openYearIds } from "../../subjects/services/subject.service";
import { resolveUnit, sectionedName, shownName } from "../../timetable/services/unit";
import { analyse } from "../../timetable/services/checker";
import { assertPrePrimary } from "../../timetable/services/prePrimary";
import { busyFrom, loadWorld, unitDays, unitKey } from "../../timetable/services/world";
import { ClassTeacher } from "../models/ClassTeacher";
import { Teacher } from "../models/Teacher";
import type { SetClassTeacherInput, SetHelperTeacherInput } from "../schemas/staff.schemas";

/** A unit (a section, or a class without sections) as a teacher's page lists it. */
export interface UnitRefDto {
  classId: string;
  sectionId: string | null;
  /** As the lists name it (`sectionedName`): "Class 5" with one section or none, "Class 5A" with two or more. */
  label: string;
  academicYear: { id: string; name: string };
}

export interface ClassTeacherDto {
  classId: string;
  sectionId: string | null;
  label: string;
  teacher: { id: string; name: string } | null;
  /** Only when `releaseOthers` was asked: the classes the teacher left to come here ("Class 5A"), in teaching order. */
  released?: string[];
}

/** The key of a unit in the maps below: "classId:sectionId", "classId:none" for a class without sections. */
export const unitKeyOf = (classId: Types.ObjectId | string, sectionId: Types.ObjectId | string | null) => `${classId.toString()}:${sectionId ? sectionId.toString() : "none"}`;

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/**
 * Names units for a screen: "Class 5" (one section, or none), "Class 5A" (two or more), with the year, in teaching order (the class's place,
 * then the section's name). One read each of the classes, their sections and the years named.
 */
export async function describeUnits<T extends { classId: Types.ObjectId; sectionId: Types.ObjectId | null; academicYearId: Types.ObjectId }>(
  tenantId: string,
  rows: T[]
): Promise<(T & { ref: UnitRefDto; order: number; sectionName: string })[]> {
  if (rows.length === 0) return [];
  const school = new Types.ObjectId(tenantId);
  const [classes, sections, years] = await Promise.all([
    SchoolClass.find({ tenantId: school, _id: { $in: rows.map((r) => r.classId) } }).select("name order").lean(),
    Section.find({ tenantId: school, classId: { $in: rows.map((r) => r.classId) } }).select("name classId academicYearId").lean(),
    AcademicYear.find({ tenantId: school, _id: { $in: rows.map((r) => r.academicYearId) } }).select("name").lean(),
  ]);
  const classById = new Map(classes.map((c) => [c._id.toString(), c]));
  const sectionName = new Map(sections.map((s) => [s._id.toString(), s.name]));
  // How many sections the class has in the year of the section being named.
  const yearOf = new Map(sections.map((s) => [s._id.toString(), String(s.academicYearId)]));
  const countOf = (classId: string, sectionId: string) => sections.filter((s) => s.classId.toString() === classId && String(s.academicYearId) === yearOf.get(sectionId)).length;
  const yearName = new Map(years.map((y) => [y._id.toString(), y.name]));
  return rows
    .flatMap((row) => {
      const klass = classById.get(row.classId.toString());
      if (!klass) return [];
      const section = row.sectionId ? (sectionName.get(row.sectionId.toString()) ?? null) : null;
      if (row.sectionId && section === null) return [];
      return [
        {
          ...row,
          order: klass.order,
          sectionName: section ?? "",
          ref: {
            classId: row.classId.toString(),
            sectionId: row.sectionId ? row.sectionId.toString() : null,
            label: sectionedName(klass.name, section, row.sectionId ? countOf(row.classId.toString(), row.sectionId.toString()) : 0),
            academicYear: { id: row.academicYearId.toString(), name: yearName.get(row.academicYearId.toString()) ?? "" },
          },
        },
      ];
    })
    .sort((a, b) => a.ref.academicYear.name.localeCompare(b.ref.academicYear.name) || a.order - b.order || byText(a.sectionName, b.sectionName));
}

/**
 * The class teacher of each unit: set from a class's page or a teacher's page, shown on both, and in the teacher list. A teacher who
 * leaves lets go of their classes; one whose classes are given to another teacher hands them over too.
 */
export class ClassTeacherService {
  /** Makes `teacherId` the class teacher of the unit, or takes the class teacher away (null). The teachers concerned hear of it. */
  static async set(tenantId: string, input: SetClassTeacherInput, actorId: string | null = null): Promise<ClassTeacherDto> {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    const school = new Types.ObjectId(tenantId);
    const where = {
      tenantId: school,
      academicYearId: unit.yearId,
      classId: new Types.ObjectId(unit.classId),
      sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null,
    };
    const base = { classId: unit.classId, sectionId: unit.sectionId, label: await shownName(tenantId, unit) };
    const before = (await ClassTeacher.findOne(where).select("teacherId").lean())?.teacherId.toString() ?? null;
    if (!input.teacherId) {
      await ClassTeacher.deleteOne(where);
      if (actorId) Notify.classTeacherChanged(tenantId, actorId, unit, null, before);
      return { ...base, teacher: null };
    }

    const teacher = await Teacher.findOne({ _id: input.teacherId, tenantId: school }).select("name isActive").lean();
    if (!teacher) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "teacherId", message: "Choose a teacher from your school's list" }]);
    if (!teacher.isActive) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "teacherId", message: `${teacher.name} is no longer teaching here` }]);

    // Moving (`releaseOthers`): the teacher's other posts of this year, found before anything is written.
    const others = input.releaseOthers
      ? (await ClassTeacher.find({ tenantId: school, academicYearId: unit.yearId, teacherId: teacher._id }).lean()).filter(
          (post) => !(post.classId.toString() === unit.classId && (post.sectionId ? post.sectionId.toString() : null) === unit.sectionId)
        )
      : [];

    const write = () => ClassTeacher.updateOne(where, { $set: { teacherId: teacher._id } }, { upsert: true });
    try {
      await write();
    } catch (err) {
      // Two requests made the same unit's row at once: it is there now, so this one only changes it.
      if (!isDuplicateKey(err)) throw err;
      await write();
    }
    // The helper who is now the class teacher is no longer the helper too.
    await ClassTeacher.updateOne({ ...where, helperTeacherId: teacher._id }, { $set: { helperTeacherId: null } });
    const now = { id: teacher._id.toString(), name: teacher.name };
    if (actorId) Notify.classTeacherChanged(tenantId, actorId, unit, now, before);

    let released: string[] | undefined;
    if (input.releaseOthers) {
      // The new post is kept first; then the teacher is taken off the others, and each of those classes (and the teacher) hears of it.
      released = (await describeUnits(tenantId, others)).map((p) => p.ref.label);
      if (others.length > 0) await ClassTeacher.deleteMany({ tenantId: school, _id: { $in: others.map((post) => post._id) } });
      for (const post of others) {
        try {
          const left = await resolveUnit(tenantId, post.classId.toString(), post.sectionId ? post.sectionId.toString() : null);
          if (actorId) Notify.classTeacherChanged(tenantId, actorId, left, null, now.id);
        } catch {
          // A class that cannot be read any more has nobody to tell; the post is gone all the same.
        }
      }
    }
    return { ...base, teacher: now, ...(released ? { released } : {}) };
  }

  /**
   * The helper teacher of a Pre-Primary class (null takes them away). The class has its class (mother) teacher first. In a week kept the
   * Mother teacher way the helper is with the class whenever it has a lesson, so a teacher busy then is refused.
   */
  static async setHelper(tenantId: string, input: SetHelperTeacherInput): Promise<{ classId: string; sectionId: string | null; label: string; helper: { id: string; name: string } | null }> {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    await assertPrePrimary(tenantId, unit.classId);
    const school = new Types.ObjectId(tenantId);
    const where = { tenantId: school, academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null };
    const base = { classId: unit.classId, sectionId: unit.sectionId, label: await shownName(tenantId, unit) };
    if (!input.teacherId) {
      await ClassTeacher.updateOne(where, { $set: { helperTeacherId: null } });
      return { ...base, helper: null };
    }
    const refuse = (message: string) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "teacherId", message }]);
    const post = await ClassTeacher.findOne(where).select("teacherId").lean();
    if (!post) throw ApiError.conflict(`Choose the class teacher of ${base.label} first.`, "NO_CLASS_TEACHER");
    const teacher = await Teacher.findOne({ _id: input.teacherId, tenantId: school }).select("name isActive").lean();
    if (!teacher) throw refuse("Choose a teacher from your school's list");
    if (!teacher.isActive) throw refuse(`${teacher.name} is no longer teaching here`);
    if (post.teacherId.equals(teacher._id)) throw refuse(`${teacher.name} is the class teacher of this class already`);

    const world = await loadWorld(tenantId, unit.yearId);
    const key = unitKey(unit.classId, unit.sectionId);
    const week = world.timetables.get(key);
    const asHelper = world.teachers.get(teacher._id.toString());
    if (week?.style === "mother" && asHelper) {
      const clash = analyse({ days: unitDays(world, unit.classId), cells: week.cells, allotments: world.allotments.get(key) ?? new Map(), teachers: world.teachers, busy: busyFrom(world, key), wholeDays: true, helper: asHelper }).issues.find(
        (i) => i.code === "TEACHER_BUSY" && i.teacherId === asHelper.id
      );
      if (clash) throw ApiError.conflict(clash.message, "TEACHER_BUSY");
    }
    await ClassTeacher.updateOne(where, { $set: { helperTeacherId: teacher._id } });
    return { ...base, helper: { id: teacher._id.toString(), name: teacher.name } };
  }

  /** Every class teacher of a year, by unit key (for the class pages). */
  static async ofYear(tenantId: string, yearId: string): Promise<Map<string, { id: string; name: string }>> {
    const school = new Types.ObjectId(tenantId);
    const posts = await ClassTeacher.find({ tenantId: school, academicYearId: new Types.ObjectId(yearId) }).lean();
    if (posts.length === 0) return new Map();
    const teachers = await Teacher.find({ tenantId: school, _id: { $in: posts.map((p) => p.teacherId) } }).select("name").lean();
    const name = new Map(teachers.map((t) => [t._id.toString(), t.name]));
    return new Map(posts.map((p) => [unitKeyOf(p.classId, p.sectionId), { id: p.teacherId.toString(), name: name.get(p.teacherId.toString()) ?? "A teacher" }]));
  }

  /** The units each teacher is the class teacher of in the running (and the next) year, as labels, by teacher id. */
  static async labelsByTeacher(tenantId: string, teacherIds?: Types.ObjectId[]): Promise<Map<string, string[]>> {
    const years = await openYearIds(tenantId);
    if (years.length === 0) return new Map();
    const posts = await ClassTeacher.find({
      tenantId: new Types.ObjectId(tenantId),
      academicYearId: { $in: years },
      ...(teacherIds ? { teacherId: { $in: teacherIds } } : {}),
    }).lean();
    const named = await describeUnits(tenantId, posts);
    const labels = new Map<string, string[]>();
    for (const p of named) labels.set(p.teacherId.toString(), [...(labels.get(p.teacherId.toString()) ?? []), p.ref.label]);
    return labels;
  }

  /** The units a teacher is the class teacher of (their page). */
  static async ofTeacher(tenantId: string, teacherId: string): Promise<UnitRefDto[]> {
    const years = await openYearIds(tenantId);
    if (years.length === 0) return [];
    const posts = await ClassTeacher.find({ tenantId: new Types.ObjectId(tenantId), academicYearId: { $in: years }, teacherId: new Types.ObjectId(teacherId) }).lean();
    return (await describeUnits(tenantId, posts)).map((p) => p.ref);
  }

  /** The teachers who are the class teacher of some unit in the running (and the next) year, or of one of `classId`'s units. */
  static async teacherIds(tenantId: string, classId?: string): Promise<Types.ObjectId[]> {
    const years = await openYearIds(tenantId);
    if (years.length === 0) return [];
    return ClassTeacher.distinct("teacherId", {
      tenantId: new Types.ObjectId(tenantId),
      academicYearId: { $in: years },
      ...(classId ? { classId: new Types.ObjectId(classId) } : {}),
    });
  }

  /** A teacher who has left is nobody's class teacher any more. */
  static async release(tenantId: string, teacherId: string): Promise<void> {
    const years = await openYearIds(tenantId);
    if (years.length === 0) return;
    await ClassTeacher.deleteMany({ tenantId: new Types.ObjectId(tenantId), academicYearId: { $in: years }, teacherId: new Types.ObjectId(teacherId) });
    await ClassTeacher.updateMany({ tenantId: new Types.ObjectId(tenantId), academicYearId: { $in: years }, helperTeacherId: new Types.ObjectId(teacherId) }, { $set: { helperTeacherId: null } });
  }

  /**
   * A new year starts with the class teachers of the year before (2026-12-29, the owner: "usse class teacher ko hi default rakho, change
   * karna ho toh kar sake"): a teacher stays with the class, Class 6 - A's is Class 6 - A's again, and so is a Pre-Primary class's helper.
   * They are changed afterwards like any other. One the new year has already is left alone, so this may run again; a teacher who no longer
   * teaches, a class that is not run any more and a section the new year does not have are left out.
   */
  static async keepForYear(school: Types.ObjectId, fromYearId: Types.ObjectId, toYearId: Types.ObjectId): Promise<void> {
    const posts = await ClassTeacher.find({ tenantId: school, academicYearId: fromYearId }).lean();
    if (posts.length === 0) return;
    const people = posts.flatMap((p) => [p.teacherId, ...(p.helperTeacherId ? [p.helperTeacherId] : [])]);
    const [teachers, classes, before, after] = await Promise.all([
      Teacher.find({ tenantId: school, _id: { $in: people }, isActive: true }).select("_id").lean(),
      SchoolClass.find({ tenantId: school, _id: { $in: posts.map((p) => p.classId) }, ...NOT_INACTIVE }).select("_id").lean(),
      Section.find({ tenantId: school, academicYearId: fromYearId }).select("nameKey").lean(),
      Section.find({ tenantId: school, academicYearId: toYearId }).select("classId nameKey").lean(),
    ]);
    const teaching = new Set(teachers.map((t) => t._id.toString()));
    const run = new Set(classes.map((c) => c._id.toString()));
    const nameOf = new Map(before.map((s) => [s._id.toString(), s.nameKey]));
    for (const post of posts) {
      if (!teaching.has(post.teacherId.toString()) || !run.has(post.classId.toString())) continue;
      const mine = after.filter((s) => s.classId.equals(post.classId));
      const section = post.sectionId ? mine.find((s) => s.nameKey === nameOf.get(post.sectionId!.toString())) : null;
      // The section is not there next year, or a class without sections has some now.
      if (post.sectionId ? !section : mine.length > 0) continue;
      const helper = post.helperTeacherId && teaching.has(post.helperTeacherId.toString()) ? post.helperTeacherId : null;
      try {
        await ClassTeacher.updateOne(
          { tenantId: school, academicYearId: toYearId, classId: post.classId, sectionId: section?._id ?? null },
          { $setOnInsert: { teacherId: post.teacherId, helperTeacherId: helper } },
          { upsert: true }
        );
      } catch (err) {
        // Set by somebody at the same moment: theirs stays.
        if (!isDuplicateKey(err)) throw err;
      }
    }
  }

  /** The classes of one teacher go to another (Give classes): their class teacher posts too. */
  static async handOver(tenantId: string, years: Types.ObjectId[], fromId: Types.ObjectId, toId: Types.ObjectId): Promise<void> {
    if (years.length === 0) return;
    await ClassTeacher.updateMany({ tenantId: new Types.ObjectId(tenantId), academicYearId: { $in: years }, teacherId: fromId }, { $set: { teacherId: toId } });
    const school = new Types.ObjectId(tenantId);
    await ClassTeacher.updateMany({ tenantId: school, academicYearId: { $in: years }, helperTeacherId: fromId }, { $set: { helperTeacherId: toId } });
    // Nobody helps the class they are the class teacher of.
    await ClassTeacher.updateMany({ tenantId: school, academicYearId: { $in: years }, teacherId: toId, helperTeacherId: toId }, { $set: { helperTeacherId: null } });
  }
}
