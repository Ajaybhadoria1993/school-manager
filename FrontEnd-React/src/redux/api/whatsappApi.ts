import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, WhatsAppAccess, WhatsAppSettings } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/** The school's own WhatsApp switch (docs/whatsapp.md). The super admin's permission is in tenantApi. */
export const whatsappApi = createApi({
  reducerPath: "whatsappApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["WhatsApp"],
  refetchOnMountOrArgChange: true,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getWhatsApp: build.query<ApiResponse<WhatsAppSettings>, void>({
      query: () => "/whatsapp",
      providesTags: ["WhatsApp"],
    }),
    setWhatsAppEnabled: build.mutation<ApiResponse<WhatsAppAccess>, boolean>({
      query: (enabled) => ({ url: "/whatsapp", method: "PUT", body: { enabled } }),
      invalidatesTags: ["WhatsApp"],
    }),
    setStaffReport: build.mutation<ApiResponse<WhatsAppSettings>, { mobile: string; time: string }>({
      query: (body) => ({ url: "/whatsapp/staff-report", method: "PUT", body }),
      invalidatesTags: ["WhatsApp"],
    }),
  }),
});

export const { useGetWhatsAppQuery, useSetWhatsAppEnabledMutation, useSetStaffReportMutation } = whatsappApi;
