import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import {
  listParams,
  type ClassItem,
  type InactiveStudent,
  type ListPage,
  type StudentCounts,
  type StudentDetail,
  type StudentProfile,
  type StudentRow,
  type StudentTab,
} from './model';

async function get<T>(url: string, params?: object): Promise<T> {
  const res = await authedApi.get(url, { params });
  return unwrap<T>(res.data);
}

export const studentsApi = {
  counts: () => get<StudentCounts>(ApiEndpoints.studentCounts),
  classes: async () =>
    (await get<{ classes: ClassItem[] }>(ApiEndpoints.classStructure)).classes,
  list: (
    tab: StudentTab,
    search: string,
    classId: string | null,
    page: number,
  ) =>
    get<ListPage<StudentRow | InactiveStudent>>(
      tab === 'inactive'
        ? ApiEndpoints.inactiveStudents
        : ApiEndpoints.students,
      listParams(tab, search, classId, page),
    ),
  detail: (id: string) => get<StudentDetail>(ApiEndpoints.student(id)),
  profile: (id: string) => get<StudentProfile>(ApiEndpoints.studentProfile(id)),
};
