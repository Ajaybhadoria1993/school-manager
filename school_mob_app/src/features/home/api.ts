import { readSpot, type DeviceSpot } from '@/core/device/location';
import { authedApi, errorCode, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type {
  CalendarItem,
  ExamPartToday,
  MyDay,
  PeriodsDay,
  ReceptionDashboard,
  ScanResult,
  SchoolDashboard,
  SchoolOffice,
} from './model';

export type MyDayOf = 'teacher' | 'staff';

/** What a scan out before school ends says: a half day (with the tick), or another reason. */
export interface LeavingEarly {
  halfDay: boolean;
  reason: string;
  told: boolean;
}

/**
 * Sends a mark. A school with a map pin answers that it needs the location: it is read then, and the mark sent again. Nobody else is asked
 * for it.
 */
async function atSchool<T>(send: (location?: DeviceSpot) => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (e) {
    if (errorCode(e) !== 'LOCATION_NEEDED') {
      throw e;
    }
    return send(await readSpot());
  }
}

export const homeApi = {
  async myDay(who: MyDayOf): Promise<MyDay> {
    const res = await authedApi.get(
      who === 'staff' ? ApiEndpoints.myStaffDay : ApiEndpoints.myTeacherDay,
    );
    return unwrap<MyDay>(res.data);
  },
  async markPresent(who: MyDayOf, evenOnLeave = false): Promise<MyDay> {
    return atSchool(async location => {
      const res = await authedApi.post(
        who === 'staff'
          ? ApiEndpoints.markStaffPresent
          : ApiEndpoints.markTeacherPresent,
        { ...(evenOnLeave ? { evenOnLeave } : {}), ...(location ? { location } : {}) },
      );
      return unwrap<MyDay>(res.data);
    });
  },
  /** Takes back one's own present mark, within 30 minutes, with why (2026-12-08). */
  async undoPresent(who: MyDayOf, reason: string): Promise<MyDay> {
    const res = await authedApi.post(
      who === 'staff'
        ? ApiEndpoints.undoStaffPresent
        : ApiEndpoints.undoTeacherPresent,
      { reason },
    );
    return unwrap<MyDay>(res.data);
  },
  /** "Half day": leaving before school ends, after telling the management team. The server signs the day out. */
  async halfDay(who: MyDayOf, reason: string): Promise<MyDay> {
    const res = await authedApi.post(
      who === 'staff'
        ? ApiEndpoints.staffHalfDay
        : ApiEndpoints.teacherHalfDay,
      { reason, told: true },
    );
    return unwrap<MyDay>(res.data);
  },
  /** The text read from the school's QR picture; `early`: the answer when the server asked why they leave early. */
  async scanQr(code: string, early?: LeavingEarly): Promise<ScanResult> {
    return atSchool(async location => {
      const res = await authedApi.post(ApiEndpoints.scanQr, {
        code,
        ...(early ? { early } : {}),
        ...(location ? { location } : {}),
      });
      return unwrap<ScanResult>(res.data);
    });
  },
  async periods(date: string): Promise<PeriodsDay> {
    const res = await authedApi.get(ApiEndpoints.myDayPeriods, {
      params: { date },
    });
    return unwrap<PeriodsDay>(res.data);
  },
  /** The orals and practicals I take today; an older server has none. */
  async examPartsToday(): Promise<ExamPartToday[]> {
    const res = await authedApi.get(ApiEndpoints.examPartsToday);
    return unwrap<{ items: ExamPartToday[] }>(res.data).items;
  },
  async calendar(from: string, to: string): Promise<CalendarItem[]> {
    const res = await authedApi.get(ApiEndpoints.calendar, {
      params: { from, to },
    });
    return unwrap<{ items: CalendarItem[] }>(res.data).items;
  },
  async schoolDashboard(
    from: string,
    to: string = from,
  ): Promise<SchoolDashboard> {
    const res = await authedApi.get(ApiEndpoints.schoolDashboard, {
      params: { from, to },
    });
    return unwrap<SchoolDashboard>(res.data);
  },
  /** The money and the inquiries of the same days (accounts.reports / inquiries.view). */
  async schoolOffice(from: string, to: string): Promise<SchoolOffice> {
    const res = await authedApi.get('/dashboard/school/office', {
      params: { from, to },
    });
    return unwrap<SchoolOffice>(res.data);
  },
  /** The front desk's day (the receptionist's home). */
  async reception(date: string): Promise<ReceptionDashboard> {
    return unwrap<ReceptionDashboard>(
      (await authedApi.get('/dashboard/reception', { params: { date } })).data,
    );
  },
};
