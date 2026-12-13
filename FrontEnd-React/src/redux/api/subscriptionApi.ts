import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, BillingCycle, Pricing, SchoolPlanRow, SubscriptionOrder, SubscriptionOverview, SubscriptionPayment } from "../../types";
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
    getSchoolPlans: build.query<ApiResponse<{ items: SchoolPlanRow[] }>, void>({ query: () => "/plans/schools", providesTags: ["SchoolPlans"] }),
    setFreeTill: build.mutation<ApiResponse<unknown>, { id: string; freeTill: string }>({
      query: ({ id, freeTill }) => ({ url: `/plans/schools/${id}/free-till`, method: "PUT", body: { freeTill } }),
      invalidatesTags: ["SchoolPlans"],
    }),

    getSubscription: build.query<ApiResponse<SubscriptionOverview>, void>({ query: () => "/subscription", providesTags: ["Subscription"] }),
    makeOrder: build.mutation<ApiResponse<SubscriptionOrder>, BillingCycle>({ query: (cycle) => ({ url: "/subscription/orders", method: "POST", body: { cycle } }) }),
    confirmOrder: build.mutation<ApiResponse<SubscriptionPayment>, string>({
      query: (id) => ({ url: `/subscription/orders/${id}/confirm`, method: "POST", body: {} }),
      invalidatesTags: ["Subscription"],
    }),
  }),
});

export const { useGetPricingQuery, useSavePricingMutation, useGetSchoolPlansQuery, useSetFreeTillMutation, useGetSubscriptionQuery, useMakeOrderMutation, useConfirmOrderMutation } = subscriptionApi;
