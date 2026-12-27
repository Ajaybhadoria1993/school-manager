import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, DayBook, MoneySummary, PaperKind, SentOnWhatsApp, SharedPaper } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";
import { fileNameOf, saveFile } from "./studentsApi";

/**
 * The accountant's papers and reports (docs/accounts.md). A PDF is downloaded through the signed-in request (the browser cannot add the sign-in to a
 * plain link); a share link is made on the server and opens without signing in. Nothing here is kept: every screen asks again.
 */
export const accountsApi = createApi({
  reducerPath: "accountsApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["DayBook"],
  keepUnusedDataFor: 0,
  endpoints: (build) => ({
    /** Saves a paper as a PDF file. */
    downloadPaper: build.mutation<null, { kind: PaperKind; id: string; sub?: string; fallbackName: string }>({
      async queryFn({ kind, id, sub, fallbackName }, _api, _extra, baseQuery) {
        const result = await baseQuery({
          url: `/accounts/papers/${kind}/${id}`,
          params: sub ? { sub } : undefined,
          responseHandler: async (response) => {
            if (!response.ok) return response.json().catch(() => null);
            saveFile(await response.blob(), fileNameOf(response.headers.get("content-disposition")) ?? fallbackName);
            return null;
          },
        });
        return result.error ? { error: result.error } : { data: null };
      },
    }),
    /** A link to the paper that opens without signing in; `notify` also tells the parents in their app (fee receipts). */
    sharePaper: build.mutation<ApiResponse<SharedPaper>, { kind: PaperKind; id: string; sub?: string; notify?: boolean }>({
      query: ({ kind, id, sub, notify }) => ({ url: `/accounts/papers/${kind}/${id}/share`, method: "POST", body: { sub, notify } }),
    }),
    /** Sends the paper to the child's parent on WhatsApp, at once; gives the number it went to. */
    sendPaperOnWhatsApp: build.mutation<ApiResponse<SentOnWhatsApp>, { kind: PaperKind; id: string; sub?: string }>({
      query: ({ kind, id, sub }) => ({ url: `/accounts/papers/${kind}/${id}/whatsapp`, method: "POST", body: { sub } }),
    }),
    getDayBook: build.query<ApiResponse<DayBook>, { from: string; to: string }>({ query: (params) => ({ url: "/accounts/day-book", params }), providesTags: ["DayBook"] }),
    getMoneySummary: build.query<ApiResponse<MoneySummary>, { from: string; to: string }>({ query: (params) => ({ url: "/accounts/summary", params }), providesTags: ["DayBook"] }),
    /** The day book as a PDF. */
    downloadDayBook: build.mutation<null, { from: string; to: string }>({
      async queryFn(params, _api, _extra, baseQuery) {
        const result = await baseQuery({
          url: "/accounts/day-book.pdf",
          params,
          responseHandler: async (response) => {
            if (!response.ok) return response.json().catch(() => null);
            saveFile(await response.blob(), fileNameOf(response.headers.get("content-disposition")) ?? `Day-book-${params.from}-${params.to}.pdf`);
            return null;
          },
        });
        return result.error ? { error: result.error } : { data: null };
      },
    }),
  }),
});

export const { useDownloadPaperMutation, useSharePaperMutation, useSendPaperOnWhatsAppMutation, useGetDayBookQuery, useGetMoneySummaryQuery, useDownloadDayBookMutation } = accountsApi;
