import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, LogFilter, SchoolHealthOverview, SchoolLogPage } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/** Only the filter's set values go in the address. */
const params = (filter: LogFilter & { page?: number }) => Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined && v !== ""));

/** The super admin's School health: each school's people and counts, and the failures kept for it (docs/school-health.md). */
export const monitoringApi = createApi({
  reducerPath: "monitoringApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Health", "Logs"],
  refetchOnMountOrArgChange: true,
  endpoints: (build) => ({
    getSchoolHealth: build.query<ApiResponse<SchoolHealthOverview>, void>({ query: () => "/monitoring/schools", providesTags: ["Health"] }),
    getLogs: build.query<ApiResponse<SchoolLogPage>, LogFilter & { page: number }>({ query: (filter) => ({ url: "/monitoring/logs", params: params(filter) }), providesTags: ["Logs"] }),
    countLogs: build.query<ApiResponse<{ count: number }>, LogFilter>({ query: (filter) => ({ url: "/monitoring/logs/count", params: params(filter) }), providesTags: ["Logs"] }),
    getRecentLogs: build.query<ApiResponse<{ count: number }>, void>({ query: () => "/monitoring/logs/recent", providesTags: ["Logs"] }),
    // Deleting is for good: the screen shows how many first and asks again.
    deleteLogs: build.mutation<ApiResponse<{ deleted: number }>, LogFilter>({ query: (filter) => ({ url: "/monitoring/logs/delete", method: "POST", body: params(filter) }), invalidatesTags: ["Logs", "Health"] }),
    deleteLog: build.mutation<ApiResponse<{ deleted: number }>, string>({ query: (id) => ({ url: `/monitoring/logs/${id}`, method: "DELETE" }), invalidatesTags: ["Logs", "Health"] }),
  }),
});

export const { useGetSchoolHealthQuery, useGetLogsQuery, useLazyCountLogsQuery, useGetRecentLogsQuery, useDeleteLogsMutation, useDeleteLogMutation } = monitoringApi;
