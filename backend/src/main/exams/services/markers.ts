import { Types } from "mongoose";
import { RUNNER_ROLES, accessTo, teacherOfUser } from "../../classroom/services/access";
import type { Caller } from "../../classroom/services/leave.service";
import { myClassesOf, type MyClassRef } from "../../classroom/services/myClass.service";
import { Subject } from "../../subjects/models/Subject";
import { shownLabelOf } from "../../timetable/services/world";
import { ExamPaper } from "../models/ExamPaper";
import { LIVE } from "./live";
import type { resolveUnit } from "../../timetable/services/unit";
import { EXAMS_SCHOOL_WIDE } from "./dto";

/**
 * Whether the caller's login may enter exam marks at all: the school admin and the principal always, anyone else only with the permission the
 * marks route asks for (a teacher's "Enter exam marks", the staff's "exams.manage"). A screen shows its marks box only when this and the class and
 * the subject (`writesMarks`) say yes, so a Save button never ends in a 403.
 */
export const mayEnterMarks = (caller: Caller): boolean => RUNNER_ROLES.includes(caller.role) || (caller.permissions ?? []).some((key) => key === "exams.marks" || key === "exams.manage");

/**
 * Whether the caller writes the marks of this subject in this class (section); a caller with no part in the class at all is refused. The class's
 * own rule (access.ts: the school, the subject's teacher; the class teacher only reads another teacher's), and since 2026-12-04 a teacher the
 * published class timetable gives the subject to (a second teacher): their Result tab lists the sheet, so they must be able to fill it.
 */
export async function writesMarks(tenantId: string, caller: Caller, unit: Awaited<ReturnType<typeof resolveUnit>>, subject: { id: string; name: string }, paper?: { teacherId?: Types.ObjectId | null }): Promise<boolean> {
  // A paper that names its own teacher (an oral, a practical: no subject list of the class has a teacher for it) is that teacher's to mark, in every class it is for.
  if (paper?.teacherId && caller.role === "teacher") {
    const me = await teacherOfUser(tenantId, caller.userId);
    if (me && me._id.equals(paper.teacherId)) return true;
  }
  const timetabled = async () => {
    if (caller.role !== "teacher") return false;
    const mine = await myClassesOf(tenantId, caller.userId);
    return !!mine?.classes.some((c) => c.classId === unit.classId && c.sectionId === unit.sectionId && c.subjects.includes(subject.name));
  };
  try {
    const access = await accessTo(tenantId, caller, unit, EXAMS_SCHOOL_WIDE);
    return access.all || access.subjects.has(subject.id) || (await timetabled());
  } catch (err) {
    if (await timetabled()) return true;
    throw err;
  }
}

/**
 * `myClassesOf` with the papers that name this teacher added (2026-12-24): for each live paper of the running year set to them, the paper's subject is one of
 * the subjects they teach in every unit (section) of each class the paper is for, so the lists that go by "the subjects I teach there" (My papers, My results)
 * and the marks screens carry it with no other rule. A class they have no part in comes in as a unit they only teach in.
 */
export async function withPapersGiven<T extends { teacher: { _id: Types.ObjectId }; yearId: Types.ObjectId; world: Parameters<typeof shownLabelOf>[0]; classes: MyClassRef[] }>(tenantId: string, mine: T | null): Promise<T | null> {
  if (!mine) return mine;
  const school = new Types.ObjectId(tenantId);
  const given = await ExamPaper.find({ ...LIVE, tenantId: school, academicYearId: mine.yearId, teacherId: mine.teacher._id }).select("classIds subjectId").lean();
  if (given.length === 0) return mine;
  const subjects = await Subject.find({ tenantId: school, _id: { $in: given.map((p) => p.subjectId) } }).select("name").lean();
  const names = new Map(subjects.map((s) => [s._id.toString(), s.name]));
  const classes = mine.classes.map((c) => ({ ...c, subjects: [...c.subjects] }));
  const unitsOf = (classId: string): (string | null)[] => {
    const found = [...mine.world.allotments.keys()].filter((k) => k.startsWith(`${classId}:`)).map((k) => k.slice(classId.length + 1)).map((s) => (s === "-" ? null : s));
    return found.length > 0 ? found : [null];
  };
  for (const paper of given) {
    const name = names.get(paper.subjectId.toString());
    if (!name) continue;
    for (const classId of paper.classIds.map((c) => c.toString())) {
      for (const sectionId of unitsOf(classId)) {
        const at = classes.find((c) => c.classId === classId && c.sectionId === sectionId);
        if (at) {
          if (!at.subjects.includes(name)) at.subjects.push(name);
        } else {
          classes.push({ classId, sectionId, label: shownLabelOf(mine.world, classId, sectionId), post: null, subjects: [name] });
        }
      }
    }
  }
  return { ...mine, classes };
}
