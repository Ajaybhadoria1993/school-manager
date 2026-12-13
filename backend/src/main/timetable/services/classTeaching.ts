import type { World } from "./world";

/**
 * Who takes a class this year, each with their subjects there: from its published week (a lesson's own teacher, or the subject list's), or
 * from the subject list while the week is not published. `key` is the class's `unitKey`.
 */
export function teachingOf(world: World, key: string): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  const add = (teacherId: string | null | undefined, subjectName: string) => {
    if (teacherId) result.set(teacherId, (result.get(teacherId) ?? new Set()).add(subjectName));
  };
  const timetable = world.timetables.get(key);
  const allotments = world.allotments.get(key);
  if (timetable?.status === "published") {
    for (const cell of timetable.cells) {
      for (const lesson of cell.lessons) add(lesson.teacherId ?? allotments?.get(lesson.subjectId)?.teacherId, world.subjects.get(lesson.subjectId)?.name ?? "A subject");
    }
  } else {
    for (const a of allotments?.values() ?? []) add(a.teacherId, a.subjectName);
  }
  return result;
}
