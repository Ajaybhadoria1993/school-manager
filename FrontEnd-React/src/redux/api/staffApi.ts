import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, LeaderOptions, StaffMember, StaffMemberInput, StaffMemberList, StaffMemberQuery, StaffSettings, TeacherMedium, UpdateStaffSettingsInput, WorksAlso } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * The school's staff: the people who work for it without teaching, each added with a username and a password the school makes
 * (`/staff/members`). One read for the list (with the count of each status), one for a person; every change marks the list stale so
 * the page on screen reads it again.
 */
export const staffApi = createApi({
  reducerPath: "staffApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["StaffMember", "StaffMediums", "StaffSettings"],
  refetchOnMountOrArgChange: 60,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getStaffMembers: build.query<ApiResponse<StaffMemberList>, StaffMemberQuery>({
      query: (params) => ({ url: "/staff/members", params }),
      providesTags: ["StaffMember"],
    }),
    getStaffMember: build.query<ApiResponse<StaffMember>, string>({
      query: (id) => `/staff/members/${id}`,
      providesTags: ["StaffMember"],
    }),
    /** Which of the people who run the school may be added by whoever is signed in, and the boxes they may give. */
    getLeaderOptions: build.query<ApiResponse<LeaderOptions>, void>({
      query: () => "/staff/members/leader-options",
      providesTags: ["StaffMember"],
    }),
    /** Adds the person; with `giveLogin` their email becomes their login and the invitation is emailed. */
    createStaffMember: build.mutation<ApiResponse<StaffMember>, StaffMemberInput>({
      query: (body) => ({ url: "/staff/members", method: "POST", body }),
      invalidatesTags: ["StaffMember"],
    }),
    updateStaffMember: build.mutation<ApiResponse<StaffMember>, { id: string } & Partial<Omit<StaffMemberInput, "giveLogin">> & { isActive?: boolean; alsoLeave?: string[] }>({
      query: ({ id, ...body }) => ({ url: `/staff/members/${id}`, method: "PATCH", body }),
      invalidatesTags: (_result, _error, { isActive }) => (isActive === undefined ? ["StaffMember"] : ["StaffMember", "StaffMediums"]),
    }),
    // The school's own fields for its staff (one read, kept until they are changed).
    getStaffSettings: build.query<ApiResponse<StaffSettings>, void>({
      query: () => "/staff/members/settings",
      providesTags: ["StaffSettings"],
    }),
    updateStaffSettings: build.mutation<ApiResponse<StaffSettings>, UpdateStaffSettingsInput>({
      query: (body) => ({ url: "/staff/members/settings", method: "PUT", body }),
      // The answer is the settings as they are now: it is put into the read, so the forms follow at once.
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(staffApi.util.updateQueryData("getStaffSettings", undefined, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    // Where a staff member works, in a school with more than one medium, and adding them to another with the login they have.
    getStaffMediums: build.query<ApiResponse<{ items: TeacherMedium[] }>, string>({
      query: (id) => `/staff/members/${id}/mediums`,
      providesTags: ["StaffMediums"],
    }),
    /** The other boards / branches they still work on: asked when they are made inactive. */
    getStaffWorksAlso: build.query<ApiResponse<{ items: WorksAlso[] }>, string>({
      query: (id) => `/staff/members/${id}/works-also`,
      providesTags: ["StaffMediums"],
    }),
    addStaffToMedium: build.mutation<ApiResponse<{ items: TeacherMedium[] }>, { id: string; mediumId: string }>({
      query: ({ id, mediumId }) => ({ url: `/staff/members/${id}/mediums`, method: "POST", body: { mediumId } }),
      invalidatesTags: ["StaffMediums"],
    }),
    /** Give login access (as for a teacher): a login with an invitation, the invitation again, or a link to choose a new password. */
    giveStaffLogin: build.mutation<ApiResponse<StaffMember>, { id: string; email?: string }>({
      query: ({ id, ...body }) => ({ url: `/staff/members/${id}/login`, method: "POST", body }),
      invalidatesTags: ["StaffMember"],
    }),
    /** Reset login (the school admin): the password is taken back and the login starts again on this email. */
    resetStaffLogin: build.mutation<ApiResponse<StaffMember>, { id: string; email: string }>({
      query: ({ id, ...body }) => ({ url: `/staff/members/${id}/login/reset`, method: "POST", body }),
      invalidatesTags: ["StaffMember"],
    }),
    /** Takes away a person who has no login yet (one with a login is made inactive instead). */
    removeStaffMember: build.mutation<ApiResponse<Record<string, never>>, string>({
      query: (id) => ({ url: `/staff/members/${id}`, method: "DELETE" }),
      invalidatesTags: ["StaffMember"],
    }),
  }),
});

export const {
  useGetStaffMembersQuery,
  useGetStaffSettingsQuery,
  useUpdateStaffSettingsMutation,
  useGetLeaderOptionsQuery,
  useGetStaffMemberQuery,
  useCreateStaffMemberMutation,
  useGetStaffMediumsQuery,
  useGetStaffWorksAlsoQuery,
  useAddStaffToMediumMutation,
  useUpdateStaffMemberMutation,
  useGiveStaffLoginMutation,
  useResetStaffLoginMutation,
  useRemoveStaffMemberMutation,
} = staffApi;
