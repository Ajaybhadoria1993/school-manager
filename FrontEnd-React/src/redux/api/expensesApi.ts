import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, Expense, ExpenseBody, ExpenseList, ExpenseOptions, ExpenseQuery, Vendor, VendorBody } from "../../types";
import { accountsApi } from "./accountsApi";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/** Expenses and vendors (docs/accounts.md). A change refreshes the list and the day book, which add the same money up. */
export const expensesApi = createApi({
  reducerPath: "expensesApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Expenses", "Vendors"],
  keepUnusedDataFor: 0,
  endpoints: (build) => ({
    getExpenseOptions: build.query<ApiResponse<ExpenseOptions>, void>({ query: () => "/expenses/options", providesTags: ["Vendors"] }),
    getExpenses: build.query<ApiResponse<ExpenseList>, ExpenseQuery>({
      query: (q) => ({ url: "/expenses", params: { ...q, from: q.from || undefined, to: q.to || undefined, head: q.head || undefined, vendorId: q.vendorId || undefined, mode: q.mode || undefined, q: q.q || undefined, page: q.page && q.page > 1 ? q.page : undefined } }),
      providesTags: ["Expenses"],
    }),
    createExpense: build.mutation<ApiResponse<Expense>, ExpenseBody>({
      query: (body) => ({ url: "/expenses", method: "POST", body }),
      invalidatesTags: ["Expenses", "Vendors"],
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        // A refused request changes nothing, so the day book is asked again only when it went through.
        await queryFulfilled.then(() => dispatch(accountsApi.util.invalidateTags(["DayBook"])), () => undefined);
      },
    }),
    cancelExpense: build.mutation<ApiResponse<Expense>, { id: string; reason: string }>({
      query: ({ id, reason }) => ({ url: `/expenses/${id}/cancel`, method: "POST", body: { reason } }),
      invalidatesTags: ["Expenses", "Vendors"],
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        // A refused request changes nothing, so the day book is asked again only when it went through.
        await queryFulfilled.then(() => dispatch(accountsApi.util.invalidateTags(["DayBook"])), () => undefined);
      },
    }),
    getVendors: build.query<ApiResponse<{ items: Vendor[] }>, "active" | "inactive" | "all">({ query: (show) => ({ url: "/expenses/vendors", params: { show } }), providesTags: ["Vendors"] }),
    createVendor: build.mutation<ApiResponse<Vendor>, VendorBody>({ query: (body) => ({ url: "/expenses/vendors", method: "POST", body }), invalidatesTags: ["Vendors"] }),
    updateVendor: build.mutation<ApiResponse<Vendor>, { id: string; body: VendorBody }>({ query: ({ id, body }) => ({ url: `/expenses/vendors/${id}`, method: "PUT", body }), invalidatesTags: ["Vendors", "Expenses"] }),
    setVendorActive: build.mutation<ApiResponse<Vendor>, { id: string; active: boolean }>({
      query: ({ id, active }) => ({ url: `/expenses/vendors/${id}/${active ? "reactivate" : "deactivate"}`, method: "POST" }),
      invalidatesTags: ["Vendors"],
    }),
  }),
});

export const { useGetExpenseOptionsQuery, useGetExpensesQuery, useCreateExpenseMutation, useCancelExpenseMutation, useGetVendorsQuery, useCreateVendorMutation, useUpdateVendorMutation, useSetVendorActiveMutation } = expensesApi;
