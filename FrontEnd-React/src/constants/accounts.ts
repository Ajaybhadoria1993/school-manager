import type { ExpenseMode, PayMode } from "../types";

/** How an expense is paid, as the school reads it. */
export const EXPENSE_MODE_NAMES: Record<ExpenseMode, string> = { cash: "Cash", upi: "UPI", cheque: "Cheque", bank_transfer: "Bank transfer", card: "Card", online: "Online" };
/** A cheque and a bank transfer are written down by their number (the server asks the same). */
export const MODES_NEEDING_NUMBER: readonly string[] = ["cheque", "bank_transfer"];
export const NEEDS_NUMBER_MESSAGE = "Write the cheque or transaction number";

export const PAY_MODE_NAMES: Record<PayMode, string> = { cash: "Cash", bank_transfer: "Bank transfer", upi: "UPI", cheque: "Cheque" };
export const PAY_MODES: readonly PayMode[] = ["cash", "bank_transfer", "upi", "cheque"];

/** The mode of any money in the day book (fee receipts use another list), as words. */
export const modeName = (mode: string) => ({ ...EXPENSE_MODE_NAMES, ...PAY_MODE_NAMES, dd: "Demand draft", demand_draft: "Demand draft" } as Record<string, string>)[mode] ?? mode;

/**
 * Salary slips are paused (2026-12-07, owner: "salary ka abhi koi slip waghera generate nahi karo, abhi staff teacher ka salary daal do, jisse idea
 * rahe ki total monthly kharcha kitna hai"): Payroll is only each person's salary and the monthly total. The server refuses to make slips
 * (SLIPS_PAUSED); slips made before still show on My salary and the Day book. To bring them back, set this to false (and the server's and the app's).
 */
export const SALARY_SLIPS_PAUSED = true;
