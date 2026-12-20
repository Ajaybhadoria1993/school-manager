import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, MyRoleChange, PlatformRoleChange, RoleChange } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/** The main admin's own post: asked by them, approved or rejected by the platform team. */
export const roleChangeApi = createApi({
  reducerPath: "roleChangeApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["RoleChange"],
  refetchOnMountOrArgChange: 60,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getMyRoleChange: build.query<ApiResponse<MyRoleChange>, void>({ query: () => "/role-change", providesTags: ["RoleChange"] }),
    askRoleChange: build.mutation<ApiResponse<RoleChange>, { role: string; reason: string }>({
      query: (body) => ({ url: "/role-change", method: "POST", body }),
      invalidatesTags: ["RoleChange"],
    }),
    cancelRoleChange: build.mutation<ApiResponse<Record<string, never>>, void>({ query: () => ({ url: "/role-change", method: "DELETE" }), invalidatesTags: ["RoleChange"] }),
    getRoleChanges: build.query<ApiResponse<{ items: PlatformRoleChange[] }>, "pending" | "all">({
      query: (status) => ({ url: "/tenants/role-changes", params: { status } }),
      providesTags: ["RoleChange"],
    }),
    approveRoleChange: build.mutation<ApiResponse<RoleChange>, string>({ query: (id) => ({ url: `/tenants/role-changes/${id}/approve`, method: "POST" }), invalidatesTags: ["RoleChange"] }),
    rejectRoleChange: build.mutation<ApiResponse<RoleChange>, { id: string; reason: string }>({
      query: ({ id, reason }) => ({ url: `/tenants/role-changes/${id}/reject`, method: "POST", body: { reason } }),
      invalidatesTags: ["RoleChange"],
    }),
  }),
});

export const {
  useGetMyRoleChangeQuery,
  useAskRoleChangeMutation,
  useCancelRoleChangeMutation,
  useGetRoleChangesQuery,
  useApproveRoleChangeMutation,
  useRejectRoleChangeMutation,
} = roleChangeApi;
