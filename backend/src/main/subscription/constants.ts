export const BILLING_CYCLES = ["monthly", "yearly"] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

/** Free months a new school gets until the super admin says otherwise. */
export const DEFAULT_FREE_MONTHS = 3;
/** The administrator is warned in the last days of what covers the school: a week for the free time and a yearly payment, 3 days for a month. */
export const WARN_DAYS = { free: 7, monthly: 3, yearly: 7 } as const;
/** An order left longer than this is not paid: the count of students or the price may have changed. */
export const ORDER_MINUTES = 30;
export const MAX_SLABS = 10;

/** Pro: every feature, a price for each student. Basic: a flat yearly price, with the features below off unless the all-features add-on is taken. */
export const TIERS = ["pro", "basic"] as const;
export type Tier = (typeof TIERS)[number];
/** Switched off for a Basic school without the add-on (features/catalog.ts keys): the ones that cost the platform storage, WhatsApp or map loads. */
export const BASIC_OFF_FEATURES = ["photoUpload", "documentUpload", "whatsapp", "busTracking"] as const;
/** Students added after a yearly plan was paid are to be paid for within this many days; after it they are overdue (warnings only). */
export const EXTRA_PAY_DAYS = 15;
/** Razorpay orders left unpaid longer than this are cleared when a new order is made (a payment may still come in for an hour or so). */
export const UNPAID_GATEWAY_ORDER_HOURS = 24;
