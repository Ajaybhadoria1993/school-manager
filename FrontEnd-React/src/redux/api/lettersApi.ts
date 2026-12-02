import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, Letter, LetterPersonType, LetterTemplates, LettersOverview, MyLetter, NewLetter, LetterKind } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * Joining and experience letters (docs/letters.md). `Letters` is the page's list (with the selected templates in it), `Letter` one letter, `MyLetters`
 * the signed-in person's own. A change of the templates answers with all of them, so the list of templates is not asked again.
 */
export const lettersApi = createApi({
  reducerPath: "lettersApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Letters", "Letter", "MyLetters", "LetterTemplates"],
  endpoints: (build) => {
    /** A change of the templates: its answer is the new list, and the Letters page's selected ones are old. */
    const templateChange = <Arg>(request: (arg: Arg) => { url: string; method: string; body?: unknown }) =>
      build.mutation<ApiResponse<LetterTemplates>, Arg>({
        query: request,
        invalidatesTags: ["Letters"],
        async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
          try {
            const { data } = await queryFulfilled;
            await dispatch(lettersApi.util.upsertQueryData("getLetterTemplates", undefined, data));
          } catch {
            // The dialog that asked says what went wrong.
          }
        },
      });
    return {
      getLetters: build.query<ApiResponse<LettersOverview>, void>({ query: () => "/letters", providesTags: ["Letters"] }),
      getLetter: build.query<ApiResponse<Letter>, string>({ query: (id) => `/letters/${id}`, providesTags: (_r, _e, id) => [{ type: "Letter", id }] }),
      makeLetter: build.mutation<ApiResponse<Letter>, { type: LetterPersonType; personId: string; letter: NewLetter }>({
        query: ({ type, personId, letter }) => ({ url: `/letters/people/${type}/${personId}`, method: "POST", body: letter }),
        invalidatesTags: ["Letters"],
      }),
      cancelLetter: build.mutation<ApiResponse<Letter>, { id: string; reason: string }>({
        query: ({ id, reason }) => ({ url: `/letters/${id}/cancel`, method: "POST", body: { reason } }),
        invalidatesTags: (result, _e, { id }) => (result ? ["Letters", { type: "Letter", id }] : ["Letters"]),
      }),
      getMyLetters: build.query<ApiResponse<{ items: MyLetter[] }>, void>({ query: () => "/letters/me", providesTags: ["MyLetters"] }),
      getMyLetter: build.query<ApiResponse<Letter>, string>({ query: (id) => `/letters/me/${id}`, providesTags: ["MyLetters"] }),
      getLetterTemplates: build.query<ApiResponse<LetterTemplates>, void>({ query: () => "/letters/templates", providesTags: ["LetterTemplates"] }),
      addLetterTemplate: templateChange<{ kind: LetterKind; name: string; body: string }>((body) => ({ url: "/letters/templates", method: "POST", body })),
      saveLetterTemplate: templateChange<{ key: string; name: string; body: string }>(({ key, name, body }) => ({ url: `/letters/templates/${key}`, method: "PUT", body: { name, body } })),
      selectLetterTemplate: templateChange<string>((key) => ({ url: `/letters/templates/${key}/select`, method: "PUT" })),
      removeLetterTemplate: templateChange<string>((key) => ({ url: `/letters/templates/${key}`, method: "DELETE" })),
    };
  },
});

export const {
  useGetLettersQuery,
  useGetLetterQuery,
  useMakeLetterMutation,
  useCancelLetterMutation,
  useGetMyLettersQuery,
  useGetMyLetterQuery,
  useGetLetterTemplatesQuery,
  useAddLetterTemplateMutation,
  useSaveLetterTemplateMutation,
  useSelectLetterTemplateMutation,
  useRemoveLetterTemplateMutation,
} = lettersApi;
