import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import {
  listParams,
  type BusChoice,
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
    mark: string | null = null,
  ) =>
    get<ListPage<StudentRow | InactiveStudent>>(
      tab === 'inactive'
        ? ApiEndpoints.inactiveStudents
        : ApiEndpoints.students,
      listParams(tab, search, classId, page, mark),
    ),
  detail: (id: string) => get<StudentDetail>(ApiEndpoints.student(id)),
  profile: (id: string) => get<StudentProfile>(ApiEndpoints.studentProfile(id)),
  /** The student's photo and their parents' photos by the parent's id (2026-12-27); a photo the person may not see is simply none. */
  photos: async (id: string) => {
    const [own, parents] = await Promise.all([
      get<{ photo: string | null }>(ApiEndpoints.studentPhoto(id)).catch(() => ({ photo: null })),
      get<{ photos: Record<string, string> }>(ApiEndpoints.studentParentPhotos(id)).catch(() => ({ photos: {} as Record<string, string> })),
    ]);
    return { photo: own.photo, parents: parents.photos };
  },
  busChoices: async () =>
    (await get<{ items?: BusChoice[] }>(ApiEndpoints.studentBusChoices))
      ?.items ?? [],
  /** Puts the child on a route (no boarding stop is asked), or takes them off the bus (null). */
  setBus: async (id: string, routeId: string | null) => {
    await authedApi.patch(
      ApiEndpoints.student(id),
      routeId ? { busRouteId: routeId } : { busRouteId: null, busStop: null },
    );
  },
};
