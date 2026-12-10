import { Types } from "mongoose";
import { Department } from "../../academics/models/Department";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Allotment } from "../../subjects/models/Allotment";
import { TIMETABLE_WEEKS } from "../constants";
import { Timetable } from "../models/Timetable";
import { analyse, type AllotmentInfo } from "./checker";
import { isPrePrimaryName } from "./prePrimary";
import type { Unit } from "./unit";
import { busyFrom, checksOf, loadWorld, unitDays, unitKey } from "./world";

/**
 * The main teacher of a subject the school never named one for (2026-12-10, the owner: "jo pehle assign kiya wahi main teacher", and with two
 * teachers the one with more periods): the teacher the published timetable gives the subject to. They write its exam chapters from that moment
 * (`chapterSubjects`), and a save or a publish of the timetable also keeps them in the class's subject list (`adoptMainTeachers`).
 */
interface Cells {
  day: number;
  period: number;
  lessons: { subjectId: unknown; teacherId?: unknown }[];
}

/** Who has the most periods of each subject, of those the lessons name; with as many each, the one who comes first in the week. */
export function mostPeriods(cells: readonly Cells[]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const cell of [...cells].sort((a, b) => a.day - b.day || a.period - b.period)) {
    for (const lesson of cell.lessons) {
      if (!lesson.teacherId) continue;
      const subject = String(lesson.subjectId);
      const teacher = String(lesson.teacherId);
      const of = counts.get(subject) ?? new Map<string, number>();
      counts.set(subject, of.set(teacher, (of.get(teacher) ?? 0) + 1));
    }
  }
  // A Map keeps the order of first appearance, and only a bigger count takes over.
  return new Map([...counts].map(([subject, of]) => [subject, [...of].reduce((best, next) => (next[1] > best[1] ? next : best))[0]]));
}

interface WeekDoc {
  week?: number | null;
  status: "draft" | "published";
  cells: Cells[];
}

/** A class's usual teachers from its week documents: Week 1 decides, another week only for a subject Week 1 names nobody for. A draft gives nobody. */
function usualTeachers(docs: readonly WeekDoc[]): Map<string, string> {
  const found = new Map<string, string>();
  const ordered = [...docs].sort((a, b) => (a.week ?? 1) - (b.week ?? 1));
  // Whether a class is published is its Week 1 document's word (the others only hold lessons).
  if (!ordered.some((d) => (d.week ?? 1) === 1 && d.status === "published")) return found;
  for (const doc of ordered) for (const [subject, teacher] of mostPeriods(doc.cells)) if (!found.has(subject)) found.set(subject, teacher);
  return found;
}

const unitWhere = (tenantId: string, unit: Unit) => ({
  tenantId: new Types.ObjectId(tenantId),
  academicYearId: unit.yearId,
  classId: new Types.ObjectId(unit.classId),
  sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null,
});

/** The subjects ("classId:subjectId") whose exam chapters this teacher writes: as the main teacher, set or the timetable's, or ticked to write them. */
export async function chapterSubjects(tenantId: string, yearId: Types.ObjectId, teacherId: Types.ObjectId): Promise<Set<string>> {
  const school = new Types.ObjectId(tenantId);
  const set = await Allotment.find({ tenantId: school, academicYearId: yearId, $or: [{ teacherId }, { chapterWriterIds: teacherId }] }).select("classId subjectId").lean();
  const writes = new Set(set.map((a) => `${a.classId.toString()}:${a.subjectId.toString()}`));

  const named = await Timetable.find({ tenantId: school, academicYearId: yearId, "cells.lessons.teacherId": teacherId }).select("classId").lean();
  if (named.length === 0) return writes;
  const classIds = named.map((t) => t.classId);
  const [docs, unset] = await Promise.all([
    Timetable.find({ tenantId: school, academicYearId: yearId, classId: { $in: classIds } }).select("classId sectionId week status cells").lean(),
    Allotment.find({ tenantId: school, academicYearId: yearId, classId: { $in: classIds }, teacherId: null }).select("classId sectionId subjectId").lean(),
  ]);
  const key = (r: { classId: Types.ObjectId; sectionId?: Types.ObjectId | null }) => unitKey(r.classId.toString(), r.sectionId?.toString() ?? null);
  const byUnit = new Map<string, WeekDoc[]>();
  for (const doc of docs) byUnit.set(key(doc), [...(byUnit.get(key(doc)) ?? []), doc]);
  const usual = new Map([...byUnit].map(([unit, weeks]) => [unit, usualTeachers(weeks)]));
  for (const a of unset) {
    if (usual.get(key(a))?.get(a.subjectId.toString()) === teacherId.toString()) writes.add(`${a.classId.toString()}:${a.subjectId.toString()}`);
  }
  return writes;
}

/**
 * The class teacher of a Pre-Primary class, who is not kept as anyone's main teacher: their periods go to whoever is made the class teacher
 * next, which a main teacher would stop (the lessons would follow the subject list, not the new class teacher).
 */
async function movingTeacher(tenantId: string, unit: Unit): Promise<string | null> {
  const school = new Types.ObjectId(tenantId);
  const klass = await SchoolClass.findOne({ _id: new Types.ObjectId(unit.classId), tenantId: school }).select("departmentId").lean();
  const department = klass?.departmentId ? await Department.findOne({ _id: klass.departmentId, tenantId: school }).select("name").lean() : null;
  if (!department || !isPrePrimaryName(department.name)) return null;
  const head = await ClassTeacher.findOne(unitWhere(tenantId, unit)).select("teacherId").lean();
  return head?.teacherId.toString() ?? null;
}

/**
 * Keeps the published timetable's teacher as the main teacher of every subject of the class that has none, and lets their lessons follow it.
 * A subject is left as it is when naming them would put somebody in two places (a lesson that names nobody follows the main teacher).
 */
export async function adoptMainTeachers(tenantId: string, unit: Unit): Promise<void> {
  const where = unitWhere(tenantId, unit);
  const docs = await Timetable.find(where).select("week status cells").lean();
  const usual = usualTeachers(docs);
  if (usual.size === 0) return;
  const unset = await Allotment.find({ ...where, teacherId: null, subjectId: { $in: [...usual.keys()].map((id) => new Types.ObjectId(id)) } }).select("subjectId").lean();
  const moving = unset.length > 0 ? await movingTeacher(tenantId, unit) : null;
  const wanted = unset.map((a) => a.subjectId.toString()).filter((subjectId) => usual.get(subjectId) !== moving);
  if (wanted.length === 0) return;

  const key = unitKey(unit.classId, unit.sectionId);
  const worlds = await Promise.all(TIMETABLE_WEEKS.map((week) => loadWorld(tenantId, unit.yearId, { week })));
  const allotments = new Map<string, AllotmentInfo>(worlds[0].allotments.get(key));
  const clashes = () =>
    worlds.flatMap((world, i) =>
      analyse({ days: unitDays(world, unit.classId), cells: world.timetables.get(key)?.cells ?? [], allotments, teachers: world.teachers, busy: busyFrom(world, key), ...checksOf(world, key) })
        .issues.filter((issue) => issue.level === "error")
        .map((issue) => `${i}|${issue.code}|${issue.day ?? ""}|${issue.period ?? ""}|${issue.message}`)
    );
  const known = new Set(clashes());

  for (const subjectId of wanted) {
    const teacherId = usual.get(subjectId)!;
    const info = allotments.get(subjectId);
    if (!info || !worlds[0].teachers.get(teacherId)?.isActive) continue;
    allotments.set(subjectId, { ...info, teacherId });
    if (clashes().some((c) => !known.has(c))) {
      allotments.set(subjectId, info);
      continue;
    }
    const subject = new Types.ObjectId(subjectId);
    const teacher = new Types.ObjectId(teacherId);
    await Allotment.updateOne({ ...where, subjectId: subject, teacherId: null }, { $set: { teacherId: teacher }, $pull: { backupTeacherIds: teacher } });
    await Timetable.updateMany(where, { $set: { "cells.$[].lessons.$[l].teacherId": null } }, { arrayFilters: [{ "l.subjectId": subject, "l.teacherId": teacher }] });
  }
}
