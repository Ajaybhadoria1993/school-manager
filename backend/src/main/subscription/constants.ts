export const BILLING_CYCLES = ["monthly", "yearly"] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

/** Free months a new school gets until the super admin says otherwise. */
export const DEFAULT_FREE_MONTHS = 3;
/** The administrator is warned in the last days of what covers the school: a week for the free time and a yearly payment, 3 days for a month. */
export const WARN_DAYS = { free: 7, monthly: 3, yearly: 7 } as const;
/** An order left longer than this is not paid: the count of students or the price may have changed. */
export const ORDER_MINUTES = 30;
export const MAX_SLABS = 10;
