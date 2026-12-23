import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import {
  dayParams,
  type AttendanceAccess,
  type Register,
  type StudentsDay,
  type YearKind,
  type YearReply,
  type YearSummary,
  yearOf,
} from './model';

export const attendanceApi = {
  /** A student's, teacher's or staff member's attendance for the whole session. */
  async year(kind: YearKind, id: string): Promise<YearSummary> {
    const url =
      kind === 'student'
        ? ApiEndpoints.studentYear(id)
        : kind === 'teacher'
        ? ApiEndpoints.teacherYear(id)
        : kind === 'me'
        ? ApiEndpoints.myYear
        : ApiEndpoints.staffYear(id);
    const res = await authedApi.get(url);
    return yearOf(unwrap<YearReply>(res.data));
  },
  /** Whom a class's attendance of a day is with, and who it can be given to. */
  async access(
    unit: { classId: string; sectionId: string | null },
    date: string,
  ): Promise<AttendanceAccess> {
    const res = await authedApi.get(ApiEndpoints.classAccess, {
      params: {
        classId: unit.classId,
        sectionId: unit.sectionId ?? 'none',
        date,
      },
    });
    return unwrap<AttendanceAccess>(res.data);
  },
  /** `teacherId` null takes it back. */
  async give(input: {
    classId: string;
    sectionId: string | null;
    date: string;
    toDate?: string;
    teacherId: string | null;
  }): Promise<void> {
    await authedApi.put(ApiEndpoints.classAccess, input);
  },
  async day(
    date: string,
    classId: string | null,
    search: string,
  ): Promise<StudentsDay> {
    const res = await authedApi.get(ApiEndpoints.studentsDay, {
      params: dayParams(date, classId, search),
    });
    return unwrap<StudentsDay>(res.data);
  },
  /** Who came on which days, for one class or section: a teacher looks through My class, the school through Attendance. */
  async register(
    teacher: boolean,
    classId: string,
    sectionId: string | null,
    from: string,
    to: string,
  ): Promise<Register> {
    const res = await authedApi.get(
      teacher ? ApiEndpoints.myClassRegister : ApiEndpoints.classRegister,
      {
        params: { classId, sectionId: sectionId ?? 'none', from, to },
      },
    );
    return unwrap<Register>(res.data);
  },
};
