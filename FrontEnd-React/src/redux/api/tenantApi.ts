import { createApi } from "@reduxjs/toolkit/query/react";
import type {
  ApiResponse,
  InviteDelivery,
  InviteResult,
  InviteSchoolInput,
  SchoolOverview,
  SchoolReview,
  StatusCounts,
  TenantDecision,
  TenantListItem,
  SchoolFeatures,
  WhatsAppAccess,
  QrRequest,
} from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/** What each decision sends. An empty note is left out, as the API expects. */
function decisionBody(decision: TenantDecision, text: string, freeMonths?: number) {
  switch (decision) {
    case "approve":
      return { ...(text ? { note: text } : {}), ...(freeMonths === undefined ? {} : { freeMonths }) };
    case "reactivate":
      return text ? { note: text } : {};
    case "reject":
    case "suspend":
      return { reason: text };
  }
}

export const tenantApi = createApi({
  reducerPath: "tenantApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Tenants", "Counts", "Overview", "Review", "QrRequests"],
  refetchOnMountOrArgChange: true,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getTenants: build.query<ApiResponse<TenantListItem[]>, void>({
      query: () => "/tenants",
      providesTags: ["Tenants"],
    }),

    /** Stage totals; the sidebar badge ("waiting for approval") reads `pending` from here. */
    getTenantCounts: build.query<ApiResponse<StatusCounts>, void>({
      query: () => "/tenants/counts",
      providesTags: ["Counts"],
    }),

    getTenantOverview: build.query<ApiResponse<SchoolOverview>, void>({
      query: () => "/tenants/overview",
      providesTags: ["Overview"],
    }),

    /** Schools waiting for a new attendance QR (the super admin approves it). */
    getQrRequests: build.query<ApiResponse<QrRequest[]>, void>({
      query: () => "/tenants/qr-requests",
      providesTags: ["QrRequests"],
    }),

    decideQrRequest: build.mutation<ApiResponse<null>, { id: string; decision: "approve" | "reject" }>({
      query: ({ id, decision }) => ({ url: `/tenants/qr-requests/${id}/${decision}`, method: "POST" }),
      invalidatesTags: ["QrRequests"],
    }),

    getSchoolReview: build.query<ApiResponse<SchoolReview>, string>({
      query: (id) => `/tenants/${id}/review`,
      providesTags: (_result, _error, id) => [{ type: "Review", id }],
    }),

    inviteSchool: build.mutation<ApiResponse<InviteResult>, InviteSchoolInput>({
      query: (body) => ({ url: "/tenants/invite", method: "POST", body }),
      invalidatesTags: ["Tenants", "Counts", "Overview"],
    }),

    resendInvite: build.mutation<ApiResponse<InviteDelivery>, string>({
      query: (id) => ({ url: `/tenants/${id}/resend-invite`, method: "POST" }),
      invalidatesTags: ["Tenants", "Counts", "Overview"],
    }),

    decideTenant: build.mutation<ApiResponse<unknown>, { id: string; decision: TenantDecision; text: string; freeMonths?: number }>({
      query: ({ id, decision, text, freeMonths }) => ({
        url: `/tenants/${id}/${decision}`,
        method: "POST",
        body: decisionBody(decision, text, freeMonths),
      }),
      invalidatesTags: (_result, _error, { id }) => ["Tenants", "Counts", "Overview", { type: "Review", id }],
    }),

    setSchoolWhatsApp: build.mutation<ApiResponse<WhatsAppAccess>, { id: string; allowed: boolean }>({
      query: ({ id, allowed }) => ({ url: `/tenants/${id}/whatsapp`, method: "PUT", body: { allowed } }),
      invalidatesTags: (_result, _error, { id }) => [{ type: "Review", id }],
    }),

    getSchoolFeatures: build.query<ApiResponse<SchoolFeatures>, string>({
      query: (id) => `/tenants/${id}/features`,
      providesTags: (_result, _error, id) => [{ type: "Review", id }],
    }),

    setSchoolFeatures: build.mutation<ApiResponse<SchoolFeatures>, { id: string; disabled: string[] }>({
      query: ({ id, disabled }) => ({ url: `/tenants/${id}/features`, method: "PUT", body: { disabled } }),
      invalidatesTags: (_result, _error, { id }) => [{ type: "Review", id }],
    }),
  }),
});

export const {
  useGetSchoolFeaturesQuery,
  useSetSchoolFeaturesMutation,
  useGetTenantsQuery,
  useGetTenantCountsQuery,
  useGetTenantOverviewQuery,
  useGetSchoolReviewQuery,
  useInviteSchoolMutation,
  useResendInviteMutation,
  useDecideTenantMutation,
  useSetSchoolWhatsAppMutation,
  useGetQrRequestsQuery,
  useDecideQrRequestMutation,
} = tenantApi;
