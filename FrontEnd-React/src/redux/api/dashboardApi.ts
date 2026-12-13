import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, ReceptionDashboard, SchoolDashboard, SchoolOffice, SchoolTrend } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * The home pages' numbers, each in ONE request (2026-11-09). The school's page is about today (who came, what waits), so it is read again
 * every time the page opens instead of being served from a copy.
 */
export const dashboardApi = createApi({
  reducerPath: "dashboardApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Dashboard", "Office"],
  refetchOnMountOrArgChange: true,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    // The days the head picked: one request answers the figures, the cards and today's hours.
    getSchoolDashboard: build.query<ApiResponse<SchoolDashboard>, { from: string; to: string }>({
      query: (days) => ({ url: "/dashboard/school", params: days }),
      providesTags: ["Dashboard"],
    }),
    // The children's attendance day by day over the same days as the filter (2026-12-07: every card follows the filter).
    getSchoolTrend: build.query<ApiResponse<SchoolTrend>, { from: string; to: string }>({
      query: (days) => ({ url: "/dashboard/school/trend", params: days }),
      providesTags: ["Dashboard"],
    }),
    // The money and the front office of the same days (2026-12-07): asked only by a person who may see one of its parts. Its own tag, so a
    // saved attendance does not read the money again and a saved expense does not read the attendance again.
    getSchoolOffice: build.query<ApiResponse<SchoolOffice>, { from: string; to: string }>({
      query: (days) => ({ url: "/dashboard/school/office", params: days }),
      providesTags: ["Office"],
    }),
    // The front desk's day (2026-12-07): today, or the day asked (2026-12-12). It changes when the school's dashboard does (attendance, inquiries, fees), so it shares its tag.
    getReceptionDashboard: build.query<ApiResponse<ReceptionDashboard>, string | void>({
      query: (date) => ({ url: "/dashboard/reception", params: date ? { date } : {} }),
      providesTags: ["Dashboard"],
    }),
  }),
});

export const { useGetSchoolDashboardQuery, useGetSchoolTrendQuery, useGetSchoolOfficeQuery, useGetReceptionDashboardQuery } = dashboardApi;
