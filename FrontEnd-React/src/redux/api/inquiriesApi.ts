import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, FollowUpBody, Inquiry, InquiryBody, InquiryList, InquiryQuery } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * Admission inquiries (docs/inquiries.md). `Inquiries` is the list (it carries the counts, so the page is one request), `Inquiry` one inquiry with its
 * follow-ups. A change answers with the inquiry, so its own page is not asked again; the list is.
 */
export const inquiriesApi = createApi({
  reducerPath: "inquiriesApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Inquiries", "Inquiry"],
  keepUnusedDataFor: 0,
  endpoints: (build) => {
    /** A change of one inquiry: the answer is the inquiry as it is now. */
    const keep = (result: ApiResponse<Inquiry> | undefined) => (result ? ["Inquiries" as const, { type: "Inquiry" as const, id: result.data.id }] : ["Inquiries" as const]);
    return {
      getInquiries: build.query<ApiResponse<InquiryList>, InquiryQuery>({
        query: (q) => ({ url: "/inquiries", params: { ...q, status: q.status || undefined, due: q.due || undefined, search: q.search || undefined, page: q.page && q.page > 1 ? q.page : undefined } }),
        providesTags: ["Inquiries"],
      }),
      getInquiry: build.query<ApiResponse<Inquiry>, string>({ query: (id) => `/inquiries/${id}`, providesTags: (_r, _e, id) => [{ type: "Inquiry", id }] }),
      createInquiry: build.mutation<ApiResponse<Inquiry>, Partial<InquiryBody>>({ query: (body) => ({ url: "/inquiries", method: "POST", body }), invalidatesTags: ["Inquiries"] }),
      updateInquiry: build.mutation<ApiResponse<Inquiry>, { id: string; body: Partial<Omit<InquiryBody, "mobile">> & { mobile?: string; status?: string } }>({
        query: ({ id, body }) => ({ url: `/inquiries/${id}`, method: "PUT", body }),
        invalidatesTags: (result) => keep(result),
      }),
      addFollowUp: build.mutation<ApiResponse<Inquiry>, { id: string; body: FollowUpBody }>({
        query: ({ id, body }) => ({ url: `/inquiries/${id}/follow-ups`, method: "POST", body }),
        invalidatesTags: (result) => keep(result),
      }),
      markInquiryAdmitted: build.mutation<ApiResponse<Inquiry>, { id: string; studentId: string }>({
        query: ({ id, studentId }) => ({ url: `/inquiries/${id}/admitted`, method: "POST", body: { studentId } }),
        invalidatesTags: (result) => keep(result),
      }),
    };
  },
});

export const { useGetInquiriesQuery, useGetInquiryQuery, useCreateInquiryMutation, useUpdateInquiryMutation, useAddFollowUpMutation, useMarkInquiryAdmittedMutation } = inquiriesApi;
