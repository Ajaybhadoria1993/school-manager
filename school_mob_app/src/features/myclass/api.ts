import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import {
  unitParams,
  marksToSend,
  type AwayClass,
  type ClassDay,
  type ClassWeek,
  type ClassTeacherDay,
  type Marks,
  type MyClassData,
  type MyClassRef,
  type SheetStudent,
} from './model';

export const myClassApi = {
  /** Every class I hold or teach; with no class named, my own is opened. */
  async roster(
    unit: Pick<MyClassRef, 'classId' | 'sectionId'> | null,
  ): Promise<MyClassData> {
    const res = await authedApi.get(ApiEndpoints.myClass, {
      params: unit ? unitParams(unit) : {},
    });
    return unwrap<MyClassData>(res.data);
  },
  /** To take: the sheet a class teacher marks. */
  async sheet(unit: MyClassRef, date: string): Promise<ClassDay> {
    const res = await authedApi.get(ApiEndpoints.classSheet, {
      params: { ...unitParams(unit), date },
    });
    return unwrap<ClassDay>(res.data);
  },
  /** The week of every class I hold a post in (the published timetable only): `week` 0 is this one, 1 the next, -1 the one before. */
  async timetables(week = 0): Promise<ClassWeek[]> {
    const res = await authedApi.get(ApiEndpoints.myClassTimetable, {
      params: week === 0 ? {} : { week },
    });
    return unwrap<{ items: ClassWeek[] }>(res.data).items;
  },
  /** Teachers of my classes who are away today or have leave ahead. */
  async away(): Promise<AwayClass[]> {
    const res = await authedApi.get(ApiEndpoints.myClassAway);
    return unwrap<{ items: AwayClass[] }>(res.data).items;
  },
  /** The class's teachers and whether they came (a post holder of the class only). */
  async teachers(unit: MyClassRef, date: string): Promise<ClassTeacherDay> {
    const res = await authedApi.get(ApiEndpoints.myClassTeachers, {
      params: { ...unitParams(unit), date },
    });
    return unwrap<ClassTeacherDay>(res.data);
  },
  /** To look at: a class I only teach. */
  async seen(unit: MyClassRef, date: string): Promise<ClassDay> {
    const res = await authedApi.get(ApiEndpoints.myClassDay, {
      params: { ...unitParams(unit), date },
    });
    return unwrap<ClassDay>(res.data);
  },
  /** The class teacher writes down a leave a family told them about: approved at once. */
  async recordLeave(leave: {
    studentId: string;
    fromDate: string;
    toDate: string;
    reason: string;
  }): Promise<void> {
    await authedApi.post(ApiEndpoints.recordLeave, leave);
  },
  async removeLeave(id: string): Promise<void> {
    await authedApi.post(ApiEndpoints.removeLeave(id));
  },
  async save(
    unit: MyClassRef,
    date: string,
    students: SheetStudent[],
    marks: Marks,
    reasons: Record<string, string>,
    periods: Record<string, number>,
  ): Promise<ClassDay> {
    const res = await authedApi.put(ApiEndpoints.classSheet, {
      classId: unit.classId,
      sectionId: unit.sectionId,
      date,
      marks: marksToSend(students, marks, reasons, periods),
    });
    return unwrap<ClassDay>(res.data);
  },
};
