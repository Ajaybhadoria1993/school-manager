import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, HistoryPage, HistoryQuery } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * The History panel (docs/history.md): who changed what and when. Read only while the panel is open (keepUnusedDataFor 0); a save anywhere
 * marks it stale (realtime/liveData.ts), so an open panel shows the new line without a refresh.
 */
export const historyApi = createApi({
  reducerPath: "historyApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["History"],
  keepUnusedDataFor: 0,
  endpoints: (build) => ({
    getHistory: build.query<ApiResponse<HistoryPage>, HistoryQuery>({
      query: ({ areas, record, before }) => ({
        url: "/history",
        params: { areas: areas && areas.length > 0 ? areas.join(",") : undefined, record: record || undefined, before: before || undefined },
      }),
      providesTags: ["History"],
    }),
  }),
});

export const { useGetHistoryQuery, useLazyGetHistoryQuery } = historyApi;
