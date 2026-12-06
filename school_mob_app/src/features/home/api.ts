import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { CalendarItem, MyDay, PeriodsDay, SchoolDashboard } from './model';

export type MyDayOf = 'teacher' | 'staff';

export const homeApi = {
  async myDay(who: MyDayOf): Promise<MyDay> {
    const res = await authedApi.get(
      who === 'staff' ? ApiEndpoints.myStaffDay : ApiEndpoints.myTeacherDay,
    );
    return unwrap<MyDay>(res.data);
  },
  async markPresent(who: MyDayOf): Promise<MyDay> {
    const res = await authedApi.post(
      who === 'staff'
        ? ApiEndpoints.markStaffPresent
        : ApiEndpoints.markTeacherPresent,
    );
    return unwrap<MyDay>(res.data);
  },
  async periods(date: string): Promise<PeriodsDay> {
    const res = await authedApi.get(ApiEndpoints.myDayPeriods, {
      params: { date },
    });
    return unwrap<PeriodsDay>(res.data);
  },
  async calendar(from: string, to: string): Promise<CalendarItem[]> {
    const res = await authedApi.get(ApiEndpoints.calendar, {
      params: { from, to },
    });
    return unwrap<{ items: CalendarItem[] }>(res.data).items;
  },
  async schoolDashboard(date: string): Promise<SchoolDashboard> {
    const res = await authedApi.get(ApiEndpoints.schoolDashboard, {
      params: { from: date, to: date },
    });
    return unwrap<SchoolDashboard>(res.data);
  },
};
