import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, InviteInfo, LoginInviteInfo, MePayload, SessionPayload } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

// For these, a 401 is the answer to the request (wrong password, bad token), not an expired session.
const ANSWER_ON_401 = { skipAuthRefresh: true } as const;

/** A form with a captcha box sends its answer in a header, not in the body. */
function captchaPost(url: string, { captchaToken, ...body }: { captchaToken?: string | null } & Record<string, unknown>) {
  return { url, method: "POST", body, headers: captchaToken ? { "x-captcha-token": captchaToken } : undefined };
}

export const authApi = createApi({
  reducerPath: "authApi",
  baseQuery: baseQueryWithReauth,
  refetchOnMountOrArgChange: true,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getMe: build.query<ApiResponse<MePayload>, void>({
      query: () => "/auth/me",
    }),

    login: build.mutation<ApiResponse<SessionPayload>, { identifier: string; password: string; captchaToken?: string | null }>({
      query: (args) => captchaPost("/auth/login", args),
      extraOptions: ANSWER_ON_401,
    }),

    logout: build.mutation<ApiResponse<unknown>, { refreshToken: string }>({
      query: (body) => ({ url: "/auth/logout", method: "POST", body }),
      extraOptions: ANSWER_ON_401,
    }),

    googleLogin: build.mutation<ApiResponse<SessionPayload>, { credential: string }>({
      query: (body) => ({ url: "/auth/google", method: "POST", body }),
      extraOptions: ANSWER_ON_401,
    }),

    googleSignup: build.mutation<ApiResponse<SessionPayload>, { credential: string; schoolName: string }>({
      query: (body) => ({ url: "/auth/google/signup", method: "POST", body }),
      extraOptions: ANSWER_ON_401,
    }),

    signup: build.mutation<ApiResponse<{ ttlHours?: number }>, { schoolName: string; email: string; captchaToken?: string | null }>({
      query: (args) => captchaPost("/auth/signup", args),
      extraOptions: ANSWER_ON_401,
    }),

    forgotPassword: build.mutation<ApiResponse<{ ttlMinutes?: number }>, { email: string; captchaToken?: string | null }>({
      query: (args) => captchaPost("/auth/forgot-password", args),
      extraOptions: ANSWER_ON_401,
    }),

    resetPassword: build.mutation<ApiResponse<SessionPayload>, { token: string | null; newPassword: string }>({
      query: (body) => ({ url: "/auth/reset-password", method: "POST", body }),
      extraOptions: ANSWER_ON_401,
    }),

    // POST, so the one-time token travels in the body and never lands in a server's access log.
    checkInvite: build.mutation<ApiResponse<InviteInfo>, { token: string }>({
      query: (body) => ({ url: "/auth/invite/check", method: "POST", body }),
      extraOptions: ANSWER_ON_401,
    }),

    acceptInvite: build.mutation<ApiResponse<SessionPayload>, { token: string; name: string; password: string }>({
      query: (body) => ({ url: "/auth/accept-invite", method: "POST", body }),
      extraOptions: ANSWER_ON_401,
    }),

    // The invitation a teacher or a staff member got with their login: who it is for, then the password they choose.
    checkLoginInvite: build.mutation<ApiResponse<LoginInviteInfo>, { token: string }>({
      query: (body) => ({ url: "/auth/login-invite/check", method: "POST", body }),
      extraOptions: ANSWER_ON_401,
    }),

    acceptLoginInvite: build.mutation<ApiResponse<SessionPayload>, { token: string; password: string }>({
      query: (body) => ({ url: "/auth/login-invite/accept", method: "POST", body }),
      extraOptions: ANSWER_ON_401,
    }),
  }),
});

export const {
  useSignupMutation,
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useCheckInviteMutation,
  useAcceptInviteMutation,
  useCheckLoginInviteMutation,
  useAcceptLoginInviteMutation,
} = authApi;
