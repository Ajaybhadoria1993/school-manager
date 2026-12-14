import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, EditSlipBody, GiveSalaryBody, GivenSalary, PayBody, PayMonth, PayMonthMade, PayPeople, PayPersonDetail, Payslip, PersonType, SalaryStructureBody } from "../../types";
import { accountsApi } from "./accountsApi";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/** Salary: each person's pay set-up, the month's slips, paying them (docs/accounts.md). Paying changes the day book, so it is asked again. */
export const payrollApi = createApi({
  reducerPath: "payrollApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["PayPeople", "PayMonth", "MySlips"],
  keepUnusedDataFor: 0,
  endpoints: (build) => {
    const daybook = async (dispatch: (a: unknown) => unknown, done: Promise<unknown>) => {
      // A refused request changes nothing, so the day book is asked again only when it went through.
      await done.then(() => dispatch(accountsApi.util.invalidateTags(["DayBook"])), () => undefined);
    };
    return {
      getPayPeople: build.query<ApiResponse<PayPeople>, { q?: string; type?: PersonType | ""; show?: "working" | "left" | "all"; month?: string }>({
        query: (p) => ({ url: "/payroll/people", params: { ...p, q: p.q || undefined, type: p.type || undefined } }),
        providesTags: ["PayPeople"],
      }),
      getPayPerson: build.query<ApiResponse<PayPersonDetail>, { type: PersonType; id: string }>({ query: ({ type, id }) => `/payroll/people/${type}/${id}` }),
      setSalary: build.mutation<ApiResponse<PayPersonDetail>, { type: PersonType; id: string; body: SalaryStructureBody }>({
        query: ({ type, id, body }) => ({ url: `/payroll/people/${type}/${id}`, method: "PUT", body }),
        invalidatesTags: ["PayPeople"],
      }),
      getPayMonth: build.query<ApiResponse<PayMonth>, string>({ query: (month) => `/payroll/months/${month}`, providesTags: ["PayMonth"] }),
      generateMonth: build.mutation<ApiResponse<PayMonthMade>, string>({ query: (month) => ({ url: `/payroll/months/${month}/generate`, method: "POST", body: {} }), invalidatesTags: ["PayMonth", "PayPeople"] }),
      payMonth: build.mutation<ApiResponse<PayMonth & { paid: number }>, { month: string; body: PayBody; slipIds?: string[] }>({
        query: ({ month, body, slipIds }) => ({ url: `/payroll/months/${month}/pay`, method: "POST", body: { ...body, slipIds } }),
        invalidatesTags: ["PayMonth"],
        onQueryStarted: (_a, { dispatch, queryFulfilled }) => daybook(dispatch as never, queryFulfilled),
      }),
      editSlip: build.mutation<ApiResponse<Payslip>, { id: string; body: EditSlipBody }>({ query: ({ id, body }) => ({ url: `/payroll/slips/${id}`, method: "PUT", body }), invalidatesTags: ["PayMonth"] }),
      paySlip: build.mutation<ApiResponse<Payslip>, { id: string; body: PayBody }>({
        query: ({ id, body }) => ({ url: `/payroll/slips/${id}/pay`, method: "POST", body }),
        invalidatesTags: ["PayMonth"],
        onQueryStarted: (_a, { dispatch, queryFulfilled }) => daybook(dispatch as never, queryFulfilled),
      }),
      reopenSlip: build.mutation<ApiResponse<Payslip>, { id: string; reason: string }>({
        query: ({ id, reason }) => ({ url: `/payroll/slips/${id}/reopen`, method: "POST", body: { reason } }),
        invalidatesTags: ["PayMonth"],
        onQueryStarted: (_a, { dispatch, queryFulfilled }) => daybook(dispatch as never, queryFulfilled),
      }),
      // A month's salary given without a slip, and undone within 24 hours: the day book changes with it.
      giveSalary: build.mutation<ApiResponse<{ paid: number; amount: number; batch: string | null }>, GiveSalaryBody>({
        query: (body) => ({ url: "/payroll/payments", method: "POST", body }),
        invalidatesTags: ["PayPeople", "MySlips"],
        onQueryStarted: (_a, { dispatch, queryFulfilled }) => daybook(dispatch as never, queryFulfilled),
      }),
      undoSalary: build.mutation<ApiResponse<{ undone: number }>, { id: string } | { batch: string }>({
        query: (p) => ({ url: "batch" in p ? `/payroll/payments/batch/${p.batch}/undo` : `/payroll/payments/${p.id}/undo`, method: "POST" }),
        invalidatesTags: ["PayPeople", "MySlips"],
        onQueryStarted: (_a, { dispatch, queryFulfilled }) => daybook(dispatch as never, queryFulfilled),
      }),
      getMySlips: build.query<ApiResponse<{ items: Payslip[]; given: GivenSalary[] }>, void>({ query: () => "/payroll/mine", providesTags: ["MySlips"] }),
    };
  },
});

export const { useGiveSalaryMutation, useUndoSalaryMutation, useGetPayPeopleQuery, useGetPayPersonQuery, useSetSalaryMutation, useGetPayMonthQuery, useGenerateMonthMutation, usePayMonthMutation, useEditSlipMutation, usePaySlipMutation, useReopenSlipMutation, useGetMySlipsQuery } = payrollApi;
