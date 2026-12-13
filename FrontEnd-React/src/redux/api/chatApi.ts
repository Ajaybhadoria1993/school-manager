import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, ChatMessage, ChatPage, ChatPerson, ChatReadSignal } from "../../types";
import type { AppDispatch } from "../store";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * Chat (docs/chat.md). What is on screen is read once; after that new messages and "read" come on the socket
 * (hooks/useLiveNotifications.ts) and are put into the cache, so nothing polls.
 */
export const chatApi = createApi({
  reducerPath: "chatApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["ChatPeople", "ChatUnread", "ChatThread"],
  endpoints: (build) => ({
    getChatPeople: build.query<ApiResponse<ChatPerson[]>, void>({
      query: () => "/chat/people",
      providesTags: ["ChatPeople"],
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
          // The page says why.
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

export const { useGetChatPeopleQuery, useGetChatUnreadQuery, useGetChatMessagesQuery, useLazyGetOlderChatMessagesQuery, useSendChatMessageMutation, useReadChatMutation } = chatApi;
