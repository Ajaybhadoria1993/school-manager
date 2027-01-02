import { createApi } from "@reduxjs/toolkit/query/react";
import type {
  AccountView,
  BusBody,
  ApiResponse,
  ClassFees,
  FeeAccount,
  FeeConfirmer,
  FeeItemBody,
  DiscountOn,
  FeePlanBody,
  FeeReminder,
  LateFine,
  FeeSection,
  FeeSectionBody,
  FeeMark,
  FeeShow,
  FeeStructure,
  FullPayBody,
  LeavingPreview,
  OwnLineBody,
  PaymentBody,
  SentOnWhatsApp,
  SpecialFees,
  SpecialFeesAnswer,
  SpecialFeesDecision,
  StudentFeeList,
  StudentType,
  UploadRead,
  UploadResult,
  UploadRow,
} from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * A change answered with the account only marks the lists it is in (and a leaving student's sum) stale: the page it was made on gets the
 * answer itself.
 */
const listStale = (result: unknown) => (result ? ["StudentFees" as const, "SpecialFees" as const, "Leaving" as const] : []);
/** Puts the account a change answered with into the page (a refused change leaves the page as it is; its window shows why). */
async function keep<T>(done: Promise<{ data: T }>, put: (data: T) => void): Promise<void> {
  try {
    put((await done).data);
  } catch {
    // Shown where the change was made.
  }
}

/**
 * The school's fees: each class's fees of a session (with the reminder), every student's fee account, receipts and the upload of paid fees.
 * One read for each page. A change of one account answers with the account, which goes straight into the page (no second read); the list of
 * students is only marked stale.
 */
export const feesApi = createApi({
  reducerPath: "feesApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Fees", "StudentFees", "FeeAccount", "SpecialFees", "FeeConfirmers", "Leaving"],
  refetchOnMountOrArgChange: true,
  endpoints: (build) => ({
    getFeeStructure: build.query<ApiResponse<FeeStructure>, void>({ query: () => "/fees/structure", providesTags: ["Fees"] }),
    addFeeItem: build.mutation<ApiResponse<ClassFees>, { classId: string; body: FeeItemBody }>({
      query: ({ classId, body }) => ({ url: `/fees/structure/${classId}/items`, method: "POST", body }),
      invalidatesTags: ["Fees"],
    }),
    updateFeeItem: build.mutation<ApiResponse<ClassFees>, { classId: string; itemId: string; body: FeeItemBody }>({
      query: ({ classId, itemId, body }) => ({ url: `/fees/structure/${classId}/items/${itemId}`, method: "PUT", body }),
      invalidatesTags: ["Fees"],
    }),
    removeFeeItem: build.mutation<ApiResponse<ClassFees>, { classId: string; itemId: string }>({
      query: ({ classId, itemId }) => ({ url: `/fees/structure/${classId}/items/${itemId}`, method: "DELETE" }),
      invalidatesTags: ["Fees"],
    }),
    saveFeePlan: build.mutation<ApiResponse<ClassFees>, { classId: string; body: FeePlanBody }>({
      query: ({ classId, body }) => ({ url: `/fees/structure/${classId}/plan`, method: "PUT", body }),
      invalidatesTags: ["Fees"],
    }),
    saveFeeSections: build.mutation<ApiResponse<{ sections: FeeSection[] }>, FeeSectionBody[]>({
      query: (sections) => ({ url: "/fees/sections", method: "PUT", body: { sections } }),
      invalidatesTags: ["Fees"],
    }),
    saveFeeReminder: build.mutation<ApiResponse<FeeReminder>, FeeReminder>({
      query: (body) => ({ url: "/fees/reminder", method: "PUT", body }),
      invalidatesTags: ["Fees"],
    }),
    // The late fine changes every student's fees: the lists and the open accounts are read again.
    saveLateFine: build.mutation<ApiResponse<{ lateFine: LateFine | null }>, { lateFine: LateFine | null }>({
      query: (body) => ({ url: "/fees/late-fine", method: "PUT", body }),
      invalidatesTags: ["Fees", "StudentFees", "FeeAccount"],
    }),
    saveFullPay: build.mutation<ApiResponse<ClassFees>, { classId: string; body: FullPayBody }>({
      query: ({ classId, body }) => ({ url: `/fees/structure/${classId}/full-pay`, method: "PUT", body }),
      invalidatesTags: ["Fees"],
    }),
    removeFullPay: build.mutation<ApiResponse<ClassFees>, string>({
      query: (classId) => ({ url: `/fees/structure/${classId}/full-pay`, method: "DELETE" }),
      invalidatesTags: ["Fees"],
    }),
    copyFees: build.mutation<ApiResponse<{ copied: number }>, { classId: string; toClassIds: string[] }>({
      query: ({ classId, toClassIds }) => ({ url: `/fees/structure/${classId}/copy`, method: "POST", body: { toClassIds } }),
      invalidatesTags: ["Fees"],
    }),

    // ---- student fees ----------------------------------------------------------------------------------------------------------------
    getStudentFees: build.query<ApiResponse<StudentFeeList>, { classId?: string; show?: FeeShow; mark?: FeeMark; q?: string; page?: number; /** The whole list at once, for paper. */ all?: boolean }>({
      query: ({ classId, show, mark, q, page, all }) => ({
        url: "/fees/students",
        params: { ...(classId ? { classId } : {}), ...(show && show !== "all" ? { show } : {}), ...(mark ? { mark } : {}), ...(q ? { q } : {}), ...(page && page > 1 ? { page } : {}), ...(all ? { all: 1 } : {}) },
      }),
      providesTags: ["StudentFees"],
    }),
    getFeeAccount: build.query<ApiResponse<FeeAccount>, AccountView>({
      query: ({ studentId, yearId }) => ({ url: `/fees/students/${studentId}`, params: yearId ? { yearId } : {} }),
      providesTags: (_result, _error, { studentId }) => [{ type: "FeeAccount", id: studentId }],
    }),
    getLeaving: build.query<ApiResponse<LeavingPreview>, { studentId: string; upTo?: string }>({
      query: ({ studentId, upTo }) => ({ url: `/students/${studentId}/leaving`, params: upTo ? { upTo } : {} }),
      providesTags: ["Leaving"],
    }),
    /** Asks the parent for the fee due, on WhatsApp, at once; gives the number it went to. */
    remindOnWhatsApp: build.mutation<ApiResponse<SentOnWhatsApp>, string>({
      query: (studentId) => ({ url: `/fees/students/${studentId}/remind`, method: "POST", body: {} }),
    }),
    setStudentType: build.mutation<ApiResponse<{ changed: number }>, { studentIds: string[]; type: StudentType }>({
      query: (body) => ({ url: "/fees/students/type", method: "PUT", body }),
      invalidatesTags: ["StudentFees", "FeeAccount"],
    }),
    setOptionalFees: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; itemIds: string[] }>({
      query: ({ view, itemIds }) => ({ url: `/fees/students/${view.studentId}/optional`, method: "PUT", body: { itemIds } }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    saveDiscount: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; body: { mode: "percent" | "amount"; value: number; on: DiscountOn; reason: string; parts?: { key: string; value?: number }[] } }>({
      query: ({ view, body }) => ({ url: `/fees/students/${view.studentId}/discount`, method: "PUT", body }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    removeDiscount: build.mutation<ApiResponse<FeeAccount>, { view: AccountView }>({
      query: ({ view }) => ({ url: `/fees/students/${view.studentId}/discount`, method: "DELETE" }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    saveOwnFees: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; lines: OwnLineBody[] }>({
      query: ({ view, lines }) => ({ url: `/fees/students/${view.studentId}/lines`, method: "PUT", body: { lines } }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    saveStudentPlan: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; body: FeePlanBody }>({
      query: ({ view, body }) => ({ url: `/fees/students/${view.studentId}/plan`, method: "PUT", body }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    resetOwnFees: build.mutation<ApiResponse<FeeAccount>, { view: AccountView }>({
      query: ({ view }) => ({ url: `/fees/students/${view.studentId}/lines`, method: "DELETE" }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    takePayment: build.mutation<ApiResponse<{ receiptId: string; account: FeeAccount }>, { view: AccountView; body: PaymentBody }>({
      query: ({ view, body }) => ({ url: `/fees/students/${view.studentId}/payments`, method: "POST", body }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, { success: true, data: data.data.account }))),
    }),
    cancelPayment: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; paymentId: string; reason: string }>({
      query: ({ view, paymentId, reason }) => ({ url: `/fees/students/${view.studentId}/payments/${paymentId}/cancel`, method: "POST", body: { reason } }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    // A cheque or a demand draft: the bank paid it (its money goes on the fees), or it came back (cancelled, a charge if the school asks one).
    clearPayment: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; paymentId: string }>({
      query: ({ view, paymentId }) => ({ url: `/fees/students/${view.studentId}/payments/${paymentId}/clear`, method: "POST" }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    bouncePayment: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; paymentId: string; reason: string; charge: number | null }>({
      query: ({ view, paymentId, ...body }) => ({ url: `/fees/students/${view.studentId}/payments/${paymentId}/bounce`, method: "POST", body }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    setBus: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; body: BusBody }>({
      query: ({ view, body }) => ({ url: `/fees/students/${view.studentId}/bus`, method: "PUT", body }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    waiveFine: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; lineId: string; reason: string }>({
      query: ({ view, lineId, reason }) => ({ url: `/fees/students/${view.studentId}/fines/${lineId}/waive`, method: "PUT", body: { reason } }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    settleFees: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; total: number; note: string; yearId?: string }>({
      query: ({ view, ...body }) => ({ url: `/fees/students/${view.studentId}/settle`, method: "POST", body }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    giveRefund: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; body: PaymentBody }>({
      query: ({ view, body }) => ({ url: `/fees/students/${view.studentId}/refunds`, method: "POST", body }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),
    cancelRefund: build.mutation<ApiResponse<FeeAccount>, { view: AccountView; refundId: string; reason: string }>({
      query: ({ view, refundId, reason }) => ({ url: `/fees/students/${view.studentId}/refunds/${refundId}/cancel`, method: "POST", body: { reason } }),
      invalidatesTags: listStale,
      onQueryStarted: ({ view }, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeAccount", view, data))),
    }),

    // ---- special fees: what single students had of their own in the session before ------------------------------------------------------
    getSpecialFees: build.query<ApiResponse<SpecialFees>, void>({ query: () => "/fees/confirm", providesTags: ["SpecialFees"] }),
    // Answered with the list as it is now.
    decideSpecialFees: build.mutation<ApiResponse<SpecialFeesAnswer>, SpecialFeesDecision>({
      query: (body) => ({ url: "/fees/confirm", method: "POST", body }),
      invalidatesTags: (result) => (result ? ["StudentFees", "FeeAccount"] : []),
      onQueryStarted: (_body, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getSpecialFees", undefined, data))),
    }),
    getFeeConfirmers: build.query<ApiResponse<{ people: FeeConfirmer[] }>, void>({ query: () => "/fees/confirm/people", providesTags: ["FeeConfirmers"] }),
    saveFeeConfirmers: build.mutation<ApiResponse<{ people: FeeConfirmer[] }>, string[]>({
      query: (userIds) => ({ url: "/fees/confirm/people", method: "PUT", body: { userIds } }),
      onQueryStarted: (_userIds, { dispatch, queryFulfilled }) => keep(queryFulfilled, (data) => void dispatch(feesApi.util.upsertQueryData("getFeeConfirmers", undefined, data))),
    }),

    // ---- money already paid, from an Excel file -----------------------------------------------------------------------------------------
    readFeeUpload: build.mutation<ApiResponse<UploadRead>, FormData>({
      query: (body) => ({ url: "/fees/collection/read", method: "POST", body }),
    }),
    enterFeeUpload: build.mutation<ApiResponse<UploadResult>, UploadRow[]>({
      query: (rows) => ({ url: "/fees/collection/import", method: "POST", body: { rows } }),
      invalidatesTags: (result) => (result ? ["StudentFees", "FeeAccount"] : []),
    }),
  }),
});

export const {
  useGetFeeStructureQuery,
  useAddFeeItemMutation,
  useUpdateFeeItemMutation,
  useRemoveFeeItemMutation,
  useSaveFeePlanMutation,
  useSaveFeeReminderMutation,
  useSaveFeeSectionsMutation,
  useSaveFullPayMutation,
  useRemoveFullPayMutation,
  useCopyFeesMutation,
  useRemindOnWhatsAppMutation,
  useGetStudentFeesQuery,
  useGetFeeAccountQuery,
  useGetLeavingQuery,
  useSetStudentTypeMutation,
  useSetOptionalFeesMutation,
  useSaveDiscountMutation,
  useRemoveDiscountMutation,
  useSaveOwnFeesMutation,
  useResetOwnFeesMutation,
  useSaveStudentPlanMutation,
  useTakePaymentMutation,
  useCancelPaymentMutation,
  useClearPaymentMutation,
  useSaveLateFineMutation,
  useWaiveFineMutation,
  useSetBusMutation,
  useBouncePaymentMutation,
  useSettleFeesMutation,
  useGiveRefundMutation,
  useCancelRefundMutation,
  useGetSpecialFeesQuery,
  useDecideSpecialFeesMutation,
  useGetFeeConfirmersQuery,
  useSaveFeeConfirmersMutation,
  useReadFeeUploadMutation,
  useEnterFeeUploadMutation,
} = feesApi;
