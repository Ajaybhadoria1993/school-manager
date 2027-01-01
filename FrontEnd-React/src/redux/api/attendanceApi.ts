import { createApi } from "@reduxjs/toolkit/query/react";
import type {
  ApiResponse,
  AttendanceMethod,
  AttendanceQr,
  DateRange,
  MyDay,
  LeavePeriodList,
  StaffLeave,
  StaffLeaveDecision,
  StaffLeaveInput,
  StaffLeaveList,
  StaffLeaveQuery,
  StaffSheet,
  StaffSheetQuery,
  StudentRange,
  StudentsDay,
  StudentsDayQuery,
  StudentsToday,
  PersonYearSummary,
  PaidLeaveRule,
  PaidLeaveRuleInput,
  StudentYearSummary,
  StaffDayInput,
  TeacherDayInput,
  TeacherMonth,
  TeacherRecord,
  TeacherSheet,
  TeacherSheetQuery,
} from "../../types";

/** Only the parts of a sheet's question that are set go in the address (no empty class, department or search). */
const setOnly = (params: Record<string, string | undefined>) => Object.fromEntries(Object.entries(params).filter((e): e is [string, string] => !!e[1]));
import { baseQueryWithReauth } from "./baseQueryWithReauth";
import { classroomApi } from "./classroomApi";
import { timetableApi } from "./timetableApi";
import type { DeviceSpot } from "../../types/location";

/**
 * Attendance for the people who run the school (2026-11-06): the students of any class and the teachers for any days (read here; the
 * students' attendance is TAKEN in `classroomApi` by the class teacher), and a teacher's own mark. These sheets are read fresh every time the
 * page opens: what the class teachers and the teachers themselves do all day must not be served from a copy.
 */
export const attendanceApi = createApi({
  reducerPath: "attendanceApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["StudentAttendance", "TeacherAttendance", "MyAttendance", "StaffAttendance", "MyStaffAttendance", "StaffLeaves", "MyLeaves", "AttendanceQr", "PaidLeave"],
  refetchOnMountOrArgChange: true,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getStudentsAttendance: build.query<ApiResponse<StudentRange>, DateRange & { classId: string; sectionId: string }>({
      query: ({ classId, sectionId, from, to }) => ({ url: "/attendance/students", params: { classId, sectionId, from, to } }),
      providesTags: ["StudentAttendance"],
    }),
    // One child's year: working days, gone, present, absent, each month (2026-12-23).
    // A teacher's and a staff member's session, read like a child's (2026-12-23).
    getTeacherYearSummary: build.query<ApiResponse<PersonYearSummary>, string>({
      query: (teacherId) => `/attendance/teachers/${teacherId}/summary`,
      providesTags: ["TeacherAttendance"],
    }),
    getStaffYearSummary: build.query<ApiResponse<PersonYearSummary>, string>({
      query: (staffId) => `/attendance/staff/${staffId}/summary`,
      providesTags: ["StaffAttendance"],
    }),
    /** The signed-in teacher's or staff member's own session, with their paid leave. */
    getMyYearSummary: build.query<ApiResponse<PersonYearSummary>, void>({
      query: () => "/attendance/me/summary",
      providesTags: ["MyAttendance", "MyStaffAttendance", "PaidLeave"],
    }),
    /** The school's paid leave rule (2026-12-23). */
    getPaidLeaveRule: build.query<ApiResponse<PaidLeaveRule>, void>({
      query: () => "/attendance/paid-leave",
      providesTags: ["PaidLeave"],
    }),
    setPaidLeaveRule: build.mutation<ApiResponse<PaidLeaveRule>, PaidLeaveRuleInput>({
      query: (body) => ({ url: "/attendance/paid-leave", method: "PUT", body }),
      invalidatesTags: ["PaidLeave", "TeacherAttendance", "StaffAttendance"],
    }),
    getStudentYearSummary: build.query<ApiResponse<StudentYearSummary>, string>({
      query: (studentId) => `/attendance/students/${studentId}/summary`,
      providesTags: ["StudentAttendance"],
    }),
    // A class (its teachers) and a search narrow it on the server (2026-11-22).
    getTeachersAttendance: build.query<ApiResponse<TeacherSheet>, TeacherSheetQuery>({
      query: ({ from, to, classId, search }) => ({ url: "/attendance/teachers", params: setOnly({ from, to, classId, search }) }),
      providesTags: ["TeacherAttendance"],
    }),
    // ---- The staff's attendance (2026-11-22), kept like the teachers' ----------------------------------------------------------------------
    /** Every staff member, those who also teach too (or one department's), with a search, for the days asked. */
    getStaffAttendance: build.query<ApiResponse<StaffSheet>, StaffSheetQuery>({
      query: ({ from, to, role, search }) => ({ url: "/attendance/staff", params: setOnly({ from, to, role, search }) }),
      providesTags: ["StaffAttendance"],
    }),
    /** The signed-in staff member's own day (today). Only they mark it: the school reads the sheet and never marks a staff day. */
    getMyStaffDay: build.query<ApiResponse<MyDay>, void>({
      query: () => "/attendance/staff/me",
      providesTags: ["MyStaffAttendance"],
    }),
    /** The signed-in staff member marks themselves present now. */
    markMeStaffPresent: build.mutation<ApiResponse<MyDay>, { evenOnLeave?: boolean; location?: DeviceSpot } | void>({
      query: (body) => ({ url: "/attendance/staff/me/present", method: "POST", body: body ?? {} }),
      invalidatesTags: ["MyStaffAttendance"],
    }),
    /** Takes back the staff member's own present mark, within 30 minutes, with why (2026-12-08). */
    undoMeStaffPresent: build.mutation<ApiResponse<MyDay>, { reason: string }>({
      query: (body) => ({ url: "/attendance/staff/me/undo", method: "POST", body }),
      invalidatesTags: ["MyStaffAttendance"],
    }),
    /** A half day from their own login (2026-12-18): logged out from now. */
    takeStaffHalfDay: build.mutation<ApiResponse<MyDay>, { reason: string; told: true }>({
      query: (body) => ({ url: "/attendance/staff/me/half-day", method: "POST", body }),
      invalidatesTags: ["MyStaffAttendance"],
    }),
    takeMyHalfDay: build.mutation<ApiResponse<MyDay>, { reason: string; told: true }>({
      query: (body) => ({ url: "/attendance/teachers/me/half-day", method: "POST", body }),
      invalidatesTags: ["MyAttendance"],
    }),
    /** The signed-in staff member's own month (this month, or "2026-10"). */
    getMyStaffMonth: build.query<ApiResponse<TeacherMonth>, string | void>({
      query: (month) => ({ url: "/attendance/staff/me/month", params: month ? { month } : {} }),
      providesTags: ["MyStaffAttendance"],
    }),
    /**
     * One day of every class (2026-11-22), each class with its children and their marks; a class (or a section) to see only it; `search` finds
     * children of every class on the server. Only what is set goes in the address.
     */
    getStudentsDay: build.query<ApiResponse<StudentsDay>, StudentsDayQuery>({
      query: ({ date, classId, sectionId, search }) => ({
        url: "/attendance/students/day",
        params: { date, ...(classId ? { classId } : {}), ...(classId && sectionId ? { sectionId } : {}), ...(search ? { search } : {}) },
      }),
      providesTags: ["StudentAttendance"],
    }),
    /** The school's attendance QR, which its teachers and staff scan with the app (2026-12-05). */
    getAttendanceQr: build.query<ApiResponse<AttendanceQr>, void>({
      query: () => "/attendance/qr",
      providesTags: ["AttendanceQr"],
    }),
    /** Makes it, or a new one in its place. */
    /** The school's way of marking: the button or the QR, and a scan on the way out (2026-12-08). */
    setAttendanceRule: build.mutation<ApiResponse<AttendanceQr>, { method: AttendanceMethod; scanOut: boolean }>({
      query: (body) => ({ url: "/attendance/qr/settings", method: "PUT", body }),
      invalidatesTags: ["AttendanceQr", "MyAttendance", "MyStaffAttendance"],
    }),
    makeAttendanceQr: build.mutation<ApiResponse<AttendanceQr>, void>({
      query: () => ({ url: "/attendance/qr", method: "POST" }),
      invalidatesTags: ["AttendanceQr"],
    }),
    /** The classes that have not taken today's attendance. */
    getStudentsToday: build.query<ApiResponse<StudentsToday>, void>({
      query: () => "/attendance/students/today",
      providesTags: ["StudentAttendance"],
    }),
    /** The signed-in teacher's own month (this month, or "2026-10"). */
    getMyMonth: build.query<ApiResponse<TeacherMonth>, string | void>({
      query: (month) => ({ url: "/attendance/teachers/me/month", params: month ? { month } : {} }),
      providesTags: ["MyAttendance"],
    }),
    /** The school marks or corrects a teacher's day. */
    setTeacherDay: build.mutation<ApiResponse<TeacherRecord>, TeacherDayInput>({
      query: ({ teacherId, ...body }) => ({ url: `/attendance/teachers/${teacherId}/day`, method: "PUT", body }),
      // One who teaches and is on the Staff list too has one mark on both sheets.
      invalidatesTags: ["TeacherAttendance", "StaffAttendance"],
    }),
    /** Undo of the school's last mark of a teacher's or a staff member's day (2026-12-26): back to how it was before it. */
    undoTeacherDay: build.mutation<ApiResponse<TeacherRecord>, { teacherId: string; date: string }>({
      query: ({ teacherId, date }) => ({ url: `/attendance/teachers/${teacherId}/day/undo`, method: "POST", body: { date } }),
      invalidatesTags: ["TeacherAttendance", "StaffAttendance"],
    }),
    undoStaffDay: build.mutation<ApiResponse<TeacherRecord>, { staffId: string; date: string }>({
      query: ({ staffId, date }) => ({ url: `/attendance/staff/${staffId}/day/undo`, method: "POST", body: { date } }),
      invalidatesTags: ["TeacherAttendance", "StaffAttendance"],
    }),
    /** The school marks a staff member's day for one who did not scan (2026-12-26). */
    setStaffDay: build.mutation<ApiResponse<TeacherRecord>, StaffDayInput>({
      query: ({ staffId, ...body }) => ({ url: `/attendance/staff/${staffId}/day`, method: "PUT", body }),
      invalidatesTags: ["TeacherAttendance", "StaffAttendance"],
    }),
    /** The signed-in teacher's own day (today). */
    getMyAttendance: build.query<ApiResponse<MyDay>, void>({
      query: () => "/attendance/teachers/me",
      providesTags: ["MyAttendance"],
    }),
    // ---- The leave of the teachers and the staff (2026-11-24) -------------------------------------------------------------------------------
    /** The school's list of the teachers' or of the staff's leave: the new requests (the nearest day first), the ones left pending, or all. */
    getStaffLeaves: build.query<ApiResponse<StaffLeaveList>, StaffLeaveQuery>({
      query: (params) => ({ url: "/attendance/leaves", params }),
      providesTags: ["StaffLeaves"],
    }),
    /** The teacher's periods on the days of a leave: asked for by the window that answers it. */
    getLeavePeriods: build.query<ApiResponse<LeavePeriodList>, string>({
      query: (id) => `/attendance/leaves/${id}/periods`,
      providesTags: ["StaffLeaves"],
    }),
    /** The school answers one: approving makes the days Leave in the attendance and puts a teacher's lessons of those days on the arrangement. */
    decideStaffLeave: build.mutation<ApiResponse<StaffLeave>, StaffLeaveDecision>({
      query: ({ id, ...body }) => ({ url: `/attendance/leaves/${id}/decide`, method: "POST", body }),
      invalidatesTags: ["StaffLeaves", "TeacherAttendance", "StaffAttendance"],
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        await queryFulfilled.then(
          () => {
            // The class timetables say who is on leave, and whose periods are to be given.
            dispatch(timetableApi.util.invalidateTags(["Arrangement", "Grid"]));
            // The count on the menu's Leave row and the page's tabs.
            dispatch(classroomApi.util.invalidateTags(["LeaveCounts"]));
          },
          () => undefined
        );
      },
    }),
    /** The signed-in teacher's or staff member's own applications, newest first. */
    getMyLeaves: build.query<ApiResponse<{ items: StaffLeave[] }>, void>({
      query: () => "/attendance/leaves/mine",
      providesTags: ["MyLeaves"],
    }),
    applyMyLeave: build.mutation<ApiResponse<StaffLeave>, StaffLeaveInput>({
      query: (body) => ({ url: "/attendance/leaves/mine", method: "POST", body }),
      invalidatesTags: ["MyLeaves", "StaffLeaves"],
    }),
    cancelMyLeave: build.mutation<ApiResponse<StaffLeave>, string>({
      query: (id) => ({ url: `/attendance/leaves/mine/${id}/cancel`, method: "POST" }),
      invalidatesTags: ["MyLeaves", "StaffLeaves", "MyAttendance", "MyStaffAttendance"],
      async onQueryStarted(_id, { dispatch, queryFulfilled }) {
        await queryFulfilled.then(() => dispatch(timetableApi.util.invalidateTags(["Arrangement"])), () => undefined);
      },
    }),
    /** The signed-in teacher marks themselves present now. */
    markMePresent: build.mutation<ApiResponse<MyDay>, { evenOnLeave?: boolean; location?: DeviceSpot } | void>({
      query: (body) => ({ url: "/attendance/teachers/me/present", method: "POST", body: body ?? {} }),
      invalidatesTags: ["MyAttendance"],
    }),
    /** Takes back the teacher's own present mark, within 30 minutes, with why (2026-12-08). */
    undoMePresent: build.mutation<ApiResponse<MyDay>, { reason: string }>({
      query: (body) => ({ url: "/attendance/teachers/me/undo", method: "POST", body }),
      invalidatesTags: ["MyAttendance"],
    }),
  }),
});

export const {
  useGetStudentsAttendanceQuery,
  useGetStudentYearSummaryQuery,
  useGetTeacherYearSummaryQuery,
  useGetStaffYearSummaryQuery,
  useGetMyYearSummaryQuery,
  useGetPaidLeaveRuleQuery,
  useSetPaidLeaveRuleMutation,
  useGetTeachersAttendanceQuery,
  useGetStaffAttendanceQuery,
  useGetMyStaffDayQuery,
  useMarkMeStaffPresentMutation,
  useGetMyStaffMonthQuery,
  useGetStudentsDayQuery,
  useGetStudentsTodayQuery,
  useGetAttendanceQrQuery,
  useMakeAttendanceQrMutation,
  useSetAttendanceRuleMutation,
  useUndoMePresentMutation,
  useUndoMeStaffPresentMutation,
  useTakeMyHalfDayMutation,
  useTakeStaffHalfDayMutation,
  useGetMyMonthQuery,
  useSetStaffDayMutation,
  useUndoStaffDayMutation,
  useUndoTeacherDayMutation,
  useSetTeacherDayMutation,
  useGetMyAttendanceQuery,
  useMarkMePresentMutation,
  useGetStaffLeavesQuery,
  useGetLeavePeriodsQuery,
  useDecideStaffLeaveMutation,
  useGetMyLeavesQuery,
  useApplyMyLeaveMutation,
  useCancelMyLeaveMutation,
} = attendanceApi;
