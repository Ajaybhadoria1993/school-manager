import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, DateRange, LoginActivityList, LoginActivityPerson } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * Login activity (docs/login-activity.md): the school admin's look at who signed in and for how long, and every teacher's and staff
 * member's screen saying it is in use. The save is quiet (no screen is told to read again), so an open list reads again by itself.
 */
export const loginActivityApi = createApi({
  reducerPath: "loginActivityApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["LoginActivity"],
  keepUnusedDataFor: 0,
  endpoints: (build) => ({
    getLoginActivity: build.query<ApiResponse<LoginActivityList>, DateRange>({
      query: ({ from, to }) => ({ url: "/login-activity", params: { from, to } }),
      providesTags: ["LoginActivity"],
    }),
    getPersonActivity: build.query<ApiResponse<LoginActivityPerson>, DateRange & { userId: string }>({
      query: ({ userId, from, to }) => ({ url: `/login-activity/${userId}`, params: { from, to } }),
      providesTags: ["LoginActivity"],
    }),
    pingActivity: build.mutation<ApiResponse<null>, void>({
      query: () => ({ url: "/login-activity/ping", method: "POST", body: { platform: "web" } }),
    }),
  }),
});

export const { useGetLoginActivityQuery, useGetPersonActivityQuery, usePingActivityMutation } = loginActivityApi;
