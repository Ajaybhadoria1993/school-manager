import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, ChangeRequest, ChangeRequestList, ChangeTarget, SentMarks } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * Change requests (docs/requests.md): what is given once (a document, a resume, a CW/HW photo, a child's marks) is changed again only by the
 * school admin, or through a request the admin accepts. `MyRequests` is the asker's own list (each page reads the state of its things from
 * it), `Requests` the admin's.
 */
export const requestsApi = createApi({
  reducerPath: "requestsApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Requests", "MyRequests", "RequestSettings"],
  keepUnusedDataFor: 30,
  endpoints: (build) => ({
    getMyRequests: build.query<ApiResponse<{ items: ChangeRequest[] }>, void>({ query: () => "/requests/mine", providesTags: ["MyRequests"] }),
    getRequests: build.query<ApiResponse<ChangeRequestList>, "pending" | "all">({ query: (status) => ({ url: "/requests", params: { status } }), providesTags: ["Requests"] }),
    createRequest: build.mutation<ApiResponse<ChangeRequest>, ChangeTarget & { reason: string; newMarks?: Omit<SentMarks, "studentId"> }>({
      query: (body) => ({ url: "/requests", method: "POST", body }),
      invalidatesTags: ["MyRequests", "Requests"],
    }),
    decideRequest: build.mutation<ApiResponse<ChangeRequest>, { id: string; approve: boolean; note?: string }>({
      query: ({ id, ...body }) => ({ url: `/requests/${id}/decide`, method: "POST", body }),
      invalidatesTags: ["Requests"],
    }),
    getRequestSettings: build.query<ApiResponse<{ principalMayDecide: boolean }>, void>({ query: () => "/requests/settings", providesTags: ["RequestSettings"] }),
    saveRequestSettings: build.mutation<ApiResponse<{ principalMayDecide: boolean }>, { principalMayDecide: boolean }>({
      query: (body) => ({ url: "/requests/settings", method: "PUT", body }),
      invalidatesTags: ["RequestSettings"],
    }),
  }),
});

export const { useGetMyRequestsQuery, useGetRequestsQuery, useCreateRequestMutation, useDecideRequestMutation, useGetRequestSettingsQuery, useSaveRequestSettingsMutation } = requestsApi;
