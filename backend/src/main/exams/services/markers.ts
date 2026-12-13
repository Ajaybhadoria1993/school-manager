import { accessTo } from "../../classroom/services/access";
import type { Caller } from "../../classroom/services/leave.service";
import { myClassesOf } from "../../classroom/services/myClass.service";
import type { resolveUnit } from "../../timetable/services/unit";
import { EXAMS_SCHOOL_WIDE } from "./dto";

/**
 * Whether the caller writes the marks of this subject in this class (section); a caller with no part in the class at all is refused. The class's
 * own rule (access.ts: the school, the subject's teacher; the class teacher only reads another teacher's), and since 2026-12-04 a teacher the
 * published class timetable gives the subject to (a second teacher): their Result tab lists the sheet, so they must be able to fill it.
 */
export async function writesMarks(tenantId: string, caller: Caller, unit: Awaited<ReturnType<typeof resolveUnit>>, subject: { id: string; name: string }): Promise<boolean> {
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
