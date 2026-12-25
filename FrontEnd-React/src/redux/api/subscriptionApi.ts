import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, BillingCycle, Offers, Pricing, SchoolPlan, SchoolPlanRow, PaymentsOverview, SubscriptionOrder, SubscriptionOverview, SubscriptionPayment, Tier } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/** What the schools pay for the software: the super admin's price list and the school's own subscription (docs/subscription.md). */
export const subscriptionApi = createApi({
  reducerPath: "subscriptionApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Pricing", "SchoolPlans", "Subscription"],
  refetchOnMountOrArgChange: true,
  endpoints: (build) => ({
    getPricing: build.query<ApiResponse<Pricing>, void>({ query: () => "/plans", providesTags: ["Pricing"] }),
    savePricing: build.mutation<ApiResponse<Pricing>, Pricing>({ query: (body) => ({ url: "/plans", method: "PUT", body }), invalidatesTags: ["Pricing", "SchoolPlans"] }),
    getOffers: build.query<ApiResponse<Offers>, void>({ query: () => "/plans/offers", providesTags: ["Pricing"] }),
    saveOffers: build.mutation<ApiResponse<Offers>, Offers>({ query: (body) => ({ url: "/plans/offers", method: "PUT", body }), invalidatesTags: ["Pricing", "SchoolPlans"] }),
    getPayments: build.query<ApiResponse<PaymentsOverview>, void>({ query: () => "/plans/payments", providesTags: ["SchoolPlans"] }),
    getSchoolPlan: build.query<ApiResponse<SchoolPlan>, string>({ query: (id) => `/plans/schools/${id}/plan`, providesTags: ["SchoolPlans"] }),
    getSchoolPlans: build.query<ApiResponse<{ items: SchoolPlanRow[] }>, void>({ query: () => "/plans/schools", providesTags: ["SchoolPlans"] }),
    setFreeTill: build.mutation<ApiResponse<unknown>, { id: string; freeTill: string }>({
      query: ({ id, freeTill }) => ({ url: `/plans/schools/${id}/free-till`, method: "PUT", body: { freeTill } }),
      invalidatesTags: ["SchoolPlans"],
    }),

    getSubscription: build.query<ApiResponse<SubscriptionOverview>, void>({ query: () => "/subscription", providesTags: ["Subscription"] }),
    // `tier` and `addon` are sent only for Basic: a Pro order is the same request it always was. `extraStudents`: pay for the students added
    // after a yearly plan (the server works out how many and the amount).
    makeOrder: build.mutation<ApiResponse<SubscriptionOrder>, { cycle: BillingCycle; tier?: Tier; addon?: boolean; addonOnly?: boolean; extraStudents?: boolean }>({
      query: (body) => ({ url: "/subscription/orders", method: "POST", body }),
    }),
    // What Razorpay checkout gave the browser goes along, for the server to check; the test step sends nothing.
    confirmOrder: build.mutation<ApiResponse<SubscriptionPayment>, { id: string; razorpayPaymentId?: string; razorpaySignature?: string }>({
      query: ({ id, ...proof }) => ({ url: `/subscription/orders/${id}/confirm`, method: "POST", body: proof }),
      invalidatesTags: ["Subscription"],
    }),
  }),
});

export const { useGetPricingQuery, useSavePricingMutation, useGetOffersQuery, useGetPaymentsQuery, useGetSchoolPlanQuery, useSaveOffersMutation, useGetSchoolPlansQuery, useSetFreeTillMutation, useGetSubscriptionQuery, useMakeOrderMutation, useConfirmOrderMutation } = subscriptionApi;
