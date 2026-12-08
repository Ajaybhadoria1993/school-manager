import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, EventBody, EventList, EventPayBody, EventReceipt, EventStudent, EventStudentShow, SchoolEvent } from "../../types";
import { accountsApi } from "./accountsApi";
import { baseQueryWithReauth } from "./baseQueryWithReauth";
import { classroomApi } from "./classroomApi";

/** Money taken or given back changes the day book; an event made, changed or taken off changes the calendar. Asked again only when it went through. */
const dayBookToo = async (_arg: unknown, { dispatch, queryFulfilled }: { dispatch: (a: unknown) => unknown; queryFulfilled: Promise<unknown> }) => {
  await queryFulfilled.then(() => dispatch(accountsApi.util.invalidateTags(["DayBook"])), () => undefined);
};
const calendarToo = async (_arg: unknown, { dispatch, queryFulfilled }: { dispatch: (a: unknown) => unknown; queryFulfilled: Promise<unknown> }) => {
  await queryFulfilled.then(() => dispatch(classroomApi.util.invalidateTags(["Calendar"])), () => undefined);
};

/** Events and functions (docs/events.md): the events of the session, each one's children and receipts, taking the money. */
export const eventsApi = createApi({
  reducerPath: "eventsApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Events", "EventStudents", "EventReceipts"],
  keepUnusedDataFor: 0,
  endpoints: (build) => ({
    getEvents: build.query<ApiResponse<EventList>, void>({ query: () => "/school-events", providesTags: ["Events"] }),
    getEvent: build.query<ApiResponse<SchoolEvent>, string>({ query: (id) => `/school-events/${id}`, providesTags: ["Events"] }),
    getEventStudents: build.query<ApiResponse<{ items: EventStudent[]; count: number }>, { id: string; classId?: string; show?: EventStudentShow; q?: string }>({
      query: ({ id, classId, show, q }) => ({ url: `/school-events/${id}/students`, params: { classId: classId || undefined, show: show && show !== "all" ? show : undefined, q: q || undefined } }),
      providesTags: ["EventStudents"],
    }),
    getEventReceipts: build.query<ApiResponse<{ items: EventReceipt[] }>, string>({ query: (id) => `/school-events/${id}/receipts`, providesTags: ["EventReceipts"] }),
    createEvent: build.mutation<ApiResponse<SchoolEvent>, EventBody>({ query: (body) => ({ url: "/school-events", method: "POST", body }), invalidatesTags: ["Events"], onQueryStarted: calendarToo }),
    updateEvent: build.mutation<ApiResponse<SchoolEvent>, { id: string; body: EventBody }>({
      query: ({ id, body }) => ({ url: `/school-events/${id}`, method: "PUT", body }),
      invalidatesTags: ["Events", "EventStudents"],
      onQueryStarted: calendarToo,
    }),
    removeEvent: build.mutation<ApiResponse<{ id: string }>, string>({ query: (id) => ({ url: `/school-events/${id}`, method: "DELETE" }), invalidatesTags: ["Events"], onQueryStarted: calendarToo }),
    payForEvent: build.mutation<ApiResponse<EventReceipt>, { id: string; studentId: string; body: EventPayBody }>({
      query: ({ id, studentId, body }) => ({ url: `/school-events/${id}/students/${studentId}/payments`, method: "POST", body }),
      invalidatesTags: ["Events", "EventStudents", "EventReceipts"],
      onQueryStarted: dayBookToo,
    }),
    setEventChoice: build.mutation<ApiResponse<unknown>, { id: string; studentId: string; joining: boolean | null }>({
      query: ({ id, studentId, joining }) => ({ url: `/school-events/${id}/students/${studentId}/choice`, method: "POST", body: { joining } }),
      invalidatesTags: ["Events", "EventStudents"],
    }),
    cancelEventReceipt: build.mutation<ApiResponse<EventReceipt>, { id: string; receiptId: string; reason: string }>({
      query: ({ id, receiptId, reason }) => ({ url: `/school-events/${id}/receipts/${receiptId}/cancel`, method: "POST", body: { reason } }),
      invalidatesTags: ["Events", "EventStudents", "EventReceipts"],
      onQueryStarted: dayBookToo,
    }),
  }),
});

export const {
  useGetEventsQuery,
  useGetEventQuery,
  useGetEventStudentsQuery,
  useGetEventReceiptsQuery,
  useCreateEventMutation,
  useUpdateEventMutation,
  useRemoveEventMutation,
  usePayForEventMutation,
  useSetEventChoiceMutation,
  useCancelEventReceiptMutation,
} = eventsApi;
