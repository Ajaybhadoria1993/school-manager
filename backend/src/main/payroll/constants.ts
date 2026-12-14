/** Salary of the school's teachers and staff (docs/accounts.md > Payroll). */
export const PERSON_TYPES = ["teacher", "staff"] as const;
export type PersonType = (typeof PERSON_TYPES)[number];

export const PAY_MODES = ["cash", "bank_transfer", "upi", "cheque"] as const;
export type PayMode = (typeof PAY_MODES)[number];
export const PAY_MODE_NAMES: Record<PayMode, string> = { cash: "Cash", bank_transfer: "Bank transfer", upi: "UPI", cheque: "Cheque" };
export const MODES_NEEDING_NUMBER: readonly PayMode[] = ["cheque", "bank_transfer"];

export const MAX_LINE_NAME = 40;
export const MAX_LINES = 12;
export const MAX_AMOUNT = 10_000_000;
export const MAX_NOTE = 300;
/** Leaves a month that are still paid (casual leave); a person's structure can say another number. */
export const DEFAULT_PAID_LEAVES = 1;
/**
 * Salary slips are paused (2026-12-07, owner: "salary ka abhi koi slip waghera generate nahi karo, abhi staff teacher ka salary daal do, jisse idea
 * rahe ki total monthly kharcha kitna hai"): a salary is set for each person and the school sees the monthly total; no slip is made. Slips made
 * before stay as they were (paid, opened again, as PDF). To bring slips back, set this to false (and the website's and the app's own switch).
 */
export const SLIPS_PAUSED = true;

/** A salary given by mistake can be undone this long after it was written down (2026-12-13, owner). */
export const UNDO_HOURS = 24;
