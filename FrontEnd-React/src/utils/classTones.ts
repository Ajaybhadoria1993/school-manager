import { TONES, type Tone } from "../constants/tones";
import type { TeacherWeek } from "../types";

interface UnitRef {
  classId: string;
  sectionId: string | null;
}

/** Each class keeps one colour on a teacher's page (danger is left out: red says something is wrong). */
const CLASS_TONES: Tone[] = ["primary", "success", "warning", "info", "navy"];

const keyOf = (u: UnitRef) => `${u.classId}|${u.sectionId}`;

/**
 * The colour of each class of a teacher, the same in every week and in the table under the timetable: the classes they were given first, then any
 * other they have a period in, then `others` (a class they are only the class teacher of).
 */
export function classTones(week: Pick<TeacherWeek, "teaches" | "lessons" | "oneDays">, others: readonly UnitRef[] = []) {
  const units = [...new Set([...week.teaches, ...week.lessons, ...(week.oneDays ?? []), ...others].map(keyOf))];
  return (u: UnitRef) => TONES[CLASS_TONES[Math.max(0, units.indexOf(keyOf(u))) % CLASS_TONES.length]];
}
