import { useGetMyClassAttendanceQuery } from "../redux/api/classroomApi";
import type { MyClass } from "../types";

/** The day's attendance of one class; nothing is asked for a day to come. The figure on a teacher's home and its card share the one read. */
export function useClassDay(c: MyClass | undefined, date: string, today: string) {
  return useGetMyClassAttendanceQuery({ classId: c?.classId ?? "", sectionId: c?.sectionId ?? null, date }, { skip: !c || date > today });
}
