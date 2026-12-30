import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, FollowUpBody, Inquiry, InquiryBody, InquiryFamilyHere, InquiryList, InquiryQuery, PersonBody, PersonInquiry, PersonInquiryList, PersonKind } from "../../types";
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
      // The thank-you on WhatsApp, a family's or another person's: nothing of the lists changes. The answer is the number it went to.
      thankOnWhatsApp: build.mutation<ApiResponse<{ mobile: string }>, { id: string; person?: boolean }>({
        query: ({ id, person }) => ({ url: `/inquiries/${person ? "people/" : ""}${id}/whatsapp`, method: "POST" }),
      }),
      // Teachers, staff and anyone else who came: their own list per tab. A save also changes the numbers on the families' tab row.
      getPeople: build.query<ApiResponse<PersonInquiryList>, { kind: PersonKind; search?: string; from?: string; to?: string; page?: number }>({
        query: (q) => ({ url: "/inquiries/people", params: { kind: q.kind, search: q.search || undefined, from: q.from, to: q.to, page: q.page && q.page > 1 ? q.page : undefined } }),
        providesTags: ["Inquiries"],
      }),
      createPerson: build.mutation<ApiResponse<PersonInquiry>, Partial<PersonBody>>({ query: (body) => ({ url: "/inquiries/people", method: "POST", body }), invalidatesTags: ["Inquiries"] }),
      updatePerson: build.mutation<ApiResponse<PersonInquiry>, { id: string; body: Partial<Omit<PersonBody, "kind">> }>({
        query: ({ id, body }) => ({ url: `/inquiries/people/${id}`, method: "PUT", body }),
        invalidatesTags: ["Inquiries"],
      }),
      savePersonResume: build.mutation<ApiResponse<PersonInquiry>, { id: string; body: FormData }>({
        query: ({ id, body }) => ({ url: `/inquiries/people/${id}/resume`, method: "PUT", body }),
        invalidatesTags: ["Inquiries"],
      }),
      removePersonResume: build.mutation<ApiResponse<PersonInquiry>, string>({ query: (id) => ({ url: `/inquiries/people/${id}/resume`, method: "DELETE" }), invalidatesTags: ["Inquiries"] }),
      // Which children of this number already study here (2026-12-30): a POST, so the number stays out of the address. Changes nothing.
      lookupInquiryFamily: build.mutation<ApiResponse<InquiryFamilyHere>, string>({ query: (mobile) => ({ url: "/inquiries/family", method: "POST", body: { mobile } }) }),
      // `childId`: which child of the inquiry was admitted (2026-12-29: an inquiry may name several).
      markInquiryAdmitted: build.mutation<ApiResponse<Inquiry>, { id: string; studentId: string; childId?: string }>({
        query: ({ id, studentId, childId }) => ({ url: `/inquiries/${id}/admitted`, method: "POST", body: { studentId, ...(childId ? { childId } : {}) } }),
        invalidatesTags: (result) => keep(result),
      }),
    };
  },
});

export const {
  useGetInquiriesQuery,
  useGetInquiryQuery,
  useCreateInquiryMutation,
  useUpdateInquiryMutation,
  useAddFollowUpMutation,
  useMarkInquiryAdmittedMutation,
  useLookupInquiryFamilyMutation,
  useThankOnWhatsAppMutation,
  useGetPeopleQuery,
  useCreatePersonMutation,
  useUpdatePersonMutation,
  useSavePersonResumeMutation,
  useRemovePersonResumeMutation,
} = inquiriesApi;
