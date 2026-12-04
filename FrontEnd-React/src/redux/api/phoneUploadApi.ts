import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, PhoneUploadCode, PhoneUploadPage, PhoneUploadStatus } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/** Bytes as base64 text, in pieces: one call with every byte as an argument is more than a browser takes. */
function base64Of(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

const withLink = (link: string) => ({ "X-Upload-Link": link });

/**
 * "Scan from phone" (backend: /phone-uploads): the computer makes a code, asks whether the phone has sent, takes the file; the phone, with
 * no sign-in, looks at the code and sends. Nothing is kept: a code lives ten minutes.
 */
export const phoneUploadApi = createApi({
  reducerPath: "phoneUploadApi",
  baseQuery: baseQueryWithReauth,
  keepUnusedDataFor: 0,
  endpoints: (build) => ({
    startPhoneUpload: build.mutation<ApiResponse<PhoneUploadCode>, void>({
      query: () => ({ url: "/phone-uploads", method: "POST" }),
    }),
    getPhoneUpload: build.query<ApiResponse<PhoneUploadStatus>, string>({
      query: (id) => `/phone-uploads/${id}`,
    }),
    /** The file the phone sent, as base64 (a string the store can hold). */
    takePhoneUpload: build.mutation<string, string>({
      async queryFn(id, _api, _extra, baseQuery) {
        const result = await baseQuery({
          url: `/phone-uploads/${id}/file`,
          responseHandler: async (response) => (response.ok ? base64Of(new Uint8Array(await response.arrayBuffer())) : response.json().catch(() => null)),
        });
        return result.error ? { error: result.error } : { data: result.data as string };
      },
    }),
    closePhoneUpload: build.mutation<ApiResponse<{ id: string }>, string>({
      query: (id) => ({ url: `/phone-uploads/${id}`, method: "DELETE" }),
    }),

    // ---- The phone (no sign-in) --------------------------------------------------------------------------------------------------------
    getPhoneCode: build.query<ApiResponse<PhoneUploadPage>, string>({
      query: (link) => ({ url: "/phone-uploads/phone", headers: withLink(link) }),
      extraOptions: { skipAuthRefresh: true },
    }),
    sendFromPhone: build.mutation<ApiResponse<{ status: "uploaded" }>, { link: string; file: File }>({
      query: ({ link, file }) => {
        const body = new FormData();
        body.append("file", file, file.name);
        return { url: "/phone-uploads/phone", method: "POST", body, headers: withLink(link) };
      },
      extraOptions: { skipAuthRefresh: true },
    }),
  }),
});

export const { useStartPhoneUploadMutation, useLazyGetPhoneUploadQuery, useTakePhoneUploadMutation, useClosePhoneUploadMutation, useGetPhoneCodeQuery, useSendFromPhoneMutation } =
  phoneUploadApi;
