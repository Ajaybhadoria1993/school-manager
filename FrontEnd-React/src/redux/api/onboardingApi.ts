import { createApi } from "@reduxjs/toolkit/query/react";
import type { AddBranchInput, ApiResponse, BranchPlaceInput, OnboardingState, UpdateSchoolProfileInput } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/** The server answers with the whole form after a change made from Settings: it replaces what was read. */
async function replaceAll(_arg: unknown, { dispatch, queryFulfilled }: { dispatch: (action: unknown) => unknown; queryFulfilled: Promise<{ data: ApiResponse<OnboardingState> }> }) {
  try {
    const { data } = await queryFulfilled;
    dispatch(
      onboardingApi.util.updateQueryData("getOnboarding", undefined, (draft) => {
        draft.data = data.data;
      }),
    );
  } catch {
    // The caller shows the error; the cache stays as it was.
  }
}

/** The server answers with the whole form: only the logo's address changes, so the boxes being typed in are not disturbed. */
async function replaceForm(_arg: unknown, { dispatch, queryFulfilled }: { dispatch: (action: unknown) => unknown; queryFulfilled: Promise<{ data: ApiResponse<OnboardingState> }> }) {
  try {
    const { data } = await queryFulfilled;
    dispatch(
      onboardingApi.util.updateQueryData("getOnboarding", undefined, (draft) => {
        if (draft.data) draft.data.steps[1].logoUrl = data.data.steps[1].logoUrl;
      }),
    );
  } catch {
    // The caller shows the error; the cache stays as it was.
  }
}

export const onboardingApi = createApi({
  reducerPath: "onboardingApi",
  baseQuery: baseQueryWithReauth,
  refetchOnMountOrArgChange: true,
  refetchOnReconnect: true,
  tagTypes: ["Onboarding"],
  endpoints: (build) => ({
    getOnboarding: build.query<ApiResponse<OnboardingState>, void>({
      query: () => "/onboarding",
      providesTags: ["Onboarding"],
    }),

    /** Saves one step (1 to 3) of the form. The server answers with the whole form, which replaces the cached one. */
    saveOnboardingStep: build.mutation<ApiResponse<OnboardingState>, { step: 1 | 2 | 3; values: unknown }>({
      query: ({ step, values }) => ({ url: `/onboarding/steps/${step}`, method: "PUT", body: values }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            onboardingApi.util.updateQueryData("getOnboarding", undefined, (draft) => {
              draft.data = data.data;
            }),
          );
        } catch {
          // The caller sees the error; the cache stays as it was.
        }
      },
    }),

    /** Edits the approved school's public details, independently of onboarding progress. */
    updateSchoolProfile: build.mutation<ApiResponse<OnboardingState>, UpdateSchoolProfileInput>({
      query: (body) => ({ url: "/onboarding/profile", method: "PUT", body }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            onboardingApi.util.updateQueryData("getOnboarding", undefined, (draft) => {
              draft.data = data.data;
            }),
          );
        } catch {
          // The caller shows the save error; leave the last saved profile in the cache.
        }
      },
    }),

    /** Changes a branch other than the first (its name, address, contact, UDISE+ code) after approval. */
    updateBranch: build.mutation<ApiResponse<OnboardingState>, { key: string; body: BranchPlaceInput }>({
      query: ({ key, body }) => ({ url: `/onboarding/branches/${encodeURIComponent(key)}`, method: "PUT", body }),
      onQueryStarted: replaceAll,
    }),

    /** Adds a branch after approval: its place, boards, classes and timing are built at once. `sideId` is the new branch's first side. */
    addBranch: build.mutation<ApiResponse<OnboardingState & { sideId: string | null }>, AddBranchInput>({
      query: (body) => ({ url: "/onboarding/branches", method: "POST", body }),
      onQueryStarted: replaceAll,
    }),

    /** The school's logo saves on its own, as soon as a picture is chosen. */
    saveLogo: build.mutation<ApiResponse<OnboardingState>, FormData>({
      query: (body) => ({ url: "/onboarding/logo", method: "PUT", body }),
      onQueryStarted: replaceForm,
    }),

    removeLogo: build.mutation<ApiResponse<OnboardingState>, void>({
      query: () => ({ url: "/onboarding/logo", method: "DELETE" }),
      onQueryStarted: replaceForm,
    }),

    /** Step 4: the school confirms that everything it entered is true. */
    confirmOnboarding: build.mutation<ApiResponse<unknown>, void>({
      query: () => ({ url: "/onboarding/steps/4", method: "PUT", body: { confirmed: true } }),
    }),

    submitOnboarding: build.mutation<ApiResponse<OnboardingState>, void>({
      query: () => ({ url: "/onboarding/submit", method: "POST" }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            onboardingApi.util.updateQueryData("getOnboarding", undefined, (draft) => {
              draft.data = data.data;
            }),
          );
        } catch {
          // The caller sees the error; the cache stays as it was.
        }
      },
    }),
  }),
});

export const {
  useGetOnboardingQuery,
  useLazyGetOnboardingQuery,
  useSaveOnboardingStepMutation,
  useUpdateSchoolProfileMutation,
  useUpdateBranchMutation,
  useAddBranchMutation,
  useConfirmOnboardingMutation,
  useSubmitOnboardingMutation,
  useSaveLogoMutation,
  useRemoveLogoMutation,
} = onboardingApi;
