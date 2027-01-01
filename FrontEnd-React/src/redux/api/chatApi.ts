import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, ChatMessage, ChatPage, ChatPerson, ChatReadSignal, ChatReport, ChatReportAction, ChatStudentsPage } from "../../types";
import type { AppDispatch } from "../store";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * Chat (docs/chat.md). What is on screen is read once; after that new messages and "read" come on the socket
 * (hooks/useLiveNotifications.ts) and are put into the cache, so nothing polls.
 */
export const chatApi = createApi({
  reducerPath: "chatApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["ChatPeople", "ChatStudents", "ChatUnread", "ChatThread", "ChatReports"],
  endpoints: (build) => ({
    getChatPeople: build.query<ApiResponse<ChatPerson[]>, void>({
      query: () => "/chat/people",
      providesTags: ["ChatPeople"],
    }),
    /** One person who is not among the people: a parent picked from the students, with no conversation yet. */
    getChatPerson: build.query<ApiResponse<ChatPerson>, string>({
      query: (userId) => `/chat/people/${encodeURIComponent(userId)}`,
      providesTags: ["ChatPeople"],
    }),
    /** The children whose parents one may write to, found by the child's or the parent's name. */
    getChatStudents: build.query<ApiResponse<ChatStudentsPage>, { q: string; page: number }>({
      query: ({ q, page }) => ({ url: "/chat/students", params: { page, ...(q ? { q } : {}) } }),
      providesTags: ["ChatStudents"],
    }),
    getChatUnread: build.query<ApiResponse<{ unread: number }>, void>({
      query: () => "/chat/unread",
      providesTags: ["ChatUnread"],
    }),
    getChatMessages: build.query<ApiResponse<ChatPage>, string>({
      query: (userId) => `/chat/${userId}/messages`,
      providesTags: (_r, _e, userId) => [{ type: "ChatThread", id: userId }],
    }),
    /** An older page (kept by the page itself, not cached). */
    getOlderChatMessages: build.query<ApiResponse<ChatPage>, { userId: string; before: string }>({
      query: ({ userId, before }) => ({ url: `/chat/${userId}/messages`, params: { before } }),
      keepUnusedDataFor: 0,
    }),
    sendChatMessage: build.mutation<ApiResponse<ChatMessage>, { userId: string; text: string }>({
      query: ({ userId, text }) => ({ url: `/chat/${userId}/messages`, method: "POST", body: { text } }),
      async onQueryStarted({ userId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(addToThread(userId, data.data));
          dispatch(chatApi.util.invalidateTags(["ChatPeople"]));
        } catch {
          // The page says why; who may be written to is read again (the class teacher changed a moment ago).
          dispatch(chatApi.util.invalidateTags(["ChatPeople"]));
        }
      },
    }),
    readChat: build.mutation<ApiResponse<{ unread: number }>, string>({
      query: (userId) => ({ url: `/chat/${userId}/read`, method: "POST" }),
      async onQueryStarted(userId, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(
            chatApi.util.updateQueryData("getChatMessages", userId, (draft) => {
              const now = new Date().toISOString();
              for (const m of draft.data.items) if (m.fromId === userId && !m.readAt) m.readAt = now;
            })
          );
          dispatch(chatApi.util.invalidateTags(["ChatPeople", "ChatUnread"]));
        } catch {
          // Read again with the next opening.
        }
      },
    }),
    /** Blocks the person or takes it back. */
    blockChat: build.mutation<ApiResponse<ChatPerson>, { userId: string; blocked: boolean }>({
      query: ({ userId, blocked }) => ({ url: `/chat/${userId}/block`, method: "POST", body: { blocked } }),
      invalidatesTags: ["ChatPeople"],
    }),
    /** Takes one of their messages off my own screen, or puts it back. */
    hideChatMessage: build.mutation<ApiResponse<null>, { userId: string; messageId: string; hidden: boolean }>({
      query: ({ userId, messageId, hidden }) => ({ url: `/chat/${userId}/messages/${messageId}/hide`, method: "POST", body: { hidden } }),
      invalidatesTags: (_r, _e, { userId }) => [{ type: "ChatThread", id: userId }, "ChatPeople"],
    }),
    /** With no `messageId` it is about the person. */
    reportChat: build.mutation<ApiResponse<null>, { userId: string; reason: string; note: string; messageId?: string }>({
      query: ({ userId, ...body }) => ({ url: `/chat/${userId}/report`, method: "POST", body }),
      invalidatesTags: ["ChatReports"],
    }),
    /** What was reported, for the admin and the principal. */
    getChatReports: build.query<ApiResponse<ChatReport[]>, void>({
      query: () => "/chat/reports",
      providesTags: ["ChatReports"],
    }),
    actOnChatReport: build.mutation<ApiResponse<ChatReport>, { id: string; action: ChatReportAction }>({
      query: ({ id, action }) => ({ url: `/chat/reports/${id}`, method: "POST", body: { action } }),
      invalidatesTags: ["ChatReports", "ChatPeople", "ChatThread"],
    }),
  }),
});

/** A message goes under its conversation, once (the send's answer and the socket both bring one's own). */
function addToThread(otherId: string, message: ChatMessage) {
  return chatApi.util.updateQueryData("getChatMessages", otherId, (draft) => {
    if (!draft.data.items.some((m) => m.id === message.id)) draft.data.items.push(message);
  });
}

/** A message that came on the socket, for the person signed in (`myId`). */
export function applyChatMessage(message: ChatMessage, myId: string) {
  return (dispatch: AppDispatch) => {
    const other = message.fromId === myId ? message.toId : message.fromId;
    dispatch(addToThread(other, message));
    dispatch(chatApi.util.invalidateTags(["ChatPeople", "ChatUnread"]));
  };
}

/** Something in my chats is not as it was (a block, a message taken away, a new report): what is on screen is read again. */
export const rereadChat = () => chatApi.util.invalidateTags(["ChatPeople", "ChatStudents", "ChatThread", "ChatUnread", "ChatReports"]);

/** Somebody read: mine are "Seen" (they read), or theirs are read (I read, in another tab). */
export function applyChatRead(signal: ChatReadSignal, myId: string) {
  return (dispatch: AppDispatch) => {
    const mine = signal.by === myId;
    const other = mine ? signal.with : signal.by;
    dispatch(
      chatApi.util.updateQueryData("getChatMessages", other, (draft) => {
        const now = new Date().toISOString();
        for (const m of draft.data.items) if (m.toId === signal.by && !m.readAt) m.readAt = now;
      })
    );
    if (mine) dispatch(chatApi.util.invalidateTags(["ChatPeople", "ChatUnread"]));
  };
}

export const {
  useGetChatPeopleQuery,
  useGetChatPersonQuery,
  useGetChatStudentsQuery,
  useGetChatUnreadQuery,
  useGetChatMessagesQuery,
  useLazyGetOlderChatMessagesQuery,
  useSendChatMessageMutation,
  useReadChatMutation,
  useBlockChatMutation,
  useHideChatMessageMutation,
  useReportChatMutation,
  useGetChatReportsQuery,
  useActOnChatReportMutation,
} = chatApi;
