import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { dayParams, type Register, type StudentsDay } from './model';

export const attendanceApi = {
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
