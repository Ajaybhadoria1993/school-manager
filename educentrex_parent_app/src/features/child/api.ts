/** Every read and write of the parent app. The server answers only for the parent's own children. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { showToast } from '@/shared/ui/toast';
import type * as T from './types';

async function read<R>(url: string, params?: object): Promise<R> {
  const res = await authedApi.get(url, { params });
  return unwrap<R>(res.data);
}

export const useChildren = () =>
  useQuery({
    queryKey: ['children'],
    queryFn: () => read<T.MyChildren>(ApiEndpoints.children),
  });

export const useChildDetail = (id: string) =>
  useQuery({
    queryKey: ['child', id],
    queryFn: () => read<T.ChildDetail>(ApiEndpoints.child(id)),
  });

export const useAttendance = (id: string, month: string, on = true) =>
  useQuery({
    queryKey: ['attendance', id, month],
    queryFn: () =>
      read<T.ChildAttendance>(ApiEndpoints.attendance(id), { month }),
    enabled: on,
  });

export const useDiary = (id: string, date: string, on = true) =>
  useQuery({
    queryKey: ['diary', id, date],
    queryFn: () => read<T.ChildDiary>(ApiEndpoints.diary(id), { date }),
    enabled: on,
  });

export const useTimetable = (id: string) =>
  useQuery({
    queryKey: ['timetable', id],
    queryFn: () => read<T.ChildTimetable | null>(ApiEndpoints.timetable(id)),
  });

export const useSpecialDays = (id: string, on = true) =>
  useQuery({
    queryKey: ['specialDays', id],
    queryFn: () =>
      read<{ items: T.SpecialDay[] }>(ApiEndpoints.specialDays(id)),
    enabled: on,
  });

export const useTests = (id: string, on = true) =>
  useQuery({
    queryKey: ['tests', id],
    queryFn: () => read<T.ChildTests>(ApiEndpoints.tests(id)),
    enabled: on,
  });

export const useExams = (id: string, on = true) =>
  useQuery({
    queryKey: ['exams', id],
    queryFn: () => read<T.ChildExams>(ApiEndpoints.exams(id)),
    enabled: on,
  });

/** Where the bus is changes every few seconds: asked again only while it can be followed. */
export const useBus = (id: string, on = true) =>
  useQuery({
    queryKey: ['bus', id],
    enabled: on,
    queryFn: () => read<T.ChildBus>(ApiEndpoints.bus(id)),
    refetchInterval: query =>
      query.state.data?.assigned && query.state.data.tracking?.enabled
        ? 10_000
        : false,
  });

export const useFees = (id: string, yearId?: string, on = true) =>
  useQuery({
    queryKey: ['fees', id, yearId ?? ''],
    queryFn: () =>
      read<T.FeeAccount>(
        ApiEndpoints.fees(id),
        yearId ? { yearId } : undefined,
      ),
    enabled: on,
  });

export const useLeaves = (id: string) =>
  useQuery({
    queryKey: ['leaves', id],
    queryFn: () => read<{ items: T.Leave[] }>(ApiEndpoints.leaves(id)),
  });

export function useApplyLeave(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { fromDate: string; toDate: string; reason: string }) =>
      authedApi.post(ApiEndpoints.leaves(id), body),
    onSuccess: () => {
      showToast('Leave sent');
      return client.invalidateQueries({ queryKey: ['leaves', id] });
    },
  });
}

export function useCancelLeave(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (leaveId: string) =>
      authedApi.post(ApiEndpoints.cancelLeave(id, leaveId)),
    onSuccess: () => {
      showToast('Leave taken back');
    },
    onError: e => showToast(apiErrorMessage(e), true),
    // Also after a refusal: the school may have answered it meanwhile.
    onSettled: () => client.invalidateQueries({ queryKey: ['leaves', id] }),
  });
}

export const useIdCard = (id: string) =>
  useQuery({
    queryKey: ['idCard', id],
    queryFn: () => read<T.IdCard>(ApiEndpoints.idCard(id)),
  });

export const useAdmitCard = (id: string, examId: string) =>
  useQuery({
    queryKey: ['admitCard', id, examId],
    queryFn: () => read<T.AdmitCard>(ApiEndpoints.admitCard(id), { examId }),
  });

export const useReportCard = (id: string, examId: string) =>
  useQuery({
    queryKey: ['reportCard', id, examId],
    queryFn: () => read<T.ReportCard>(ApiEndpoints.reportCard(id), { examId }),
  });

export const useCalendar = (from: string, to: string) =>
  useQuery({
    queryKey: ['calendar', from, to],
    queryFn: () =>
      read<{ items: T.CalendarEvent[] }>(ApiEndpoints.calendar, { from, to }),
  });

export const useNotifications = () =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      read<T.NotificationPage>(ApiEndpoints.notifications, { limit: 30 }),
  });

/** Marks one (or, with no id, all) as read. */
export function useMarkRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id?: string) =>
      authedApi.post(
        id
          ? ApiEndpoints.readNotification(id)
          : ApiEndpoints.readAllNotifications,
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications'] }),
    onError: e => showToast(apiErrorMessage(e), true),
  });
}
