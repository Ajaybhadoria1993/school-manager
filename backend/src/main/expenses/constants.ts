/** What the school spends on (docs/accounts.md > Expenses). The heads are one list for every school, so the reports add up the same way. */
export const EXPENSE_HEADS = [
  "Electricity",
  "Water",
  "Rent",
  "Internet and phone",
  "Stationery and printing",
  "Books and teaching material",
  "Repairs and maintenance",
  "Cleaning and housekeeping",
  "Transport and fuel",
  "Events and functions",
  "Sports and activities",
  "Furniture and equipment",
  "Insurance",
  "Taxes and fees",
  "Staff welfare",
  "Other",
] as const;
export type ExpenseHead = (typeof EXPENSE_HEADS)[number];

export const EXPENSE_MODES = ["cash", "upi", "cheque", "bank_transfer", "card", "online"] as const;
export type ExpenseMode = (typeof EXPENSE_MODES)[number];
/** A cheque and a bank transfer are written down by their number. */
export const MODES_NEEDING_REFERENCE: readonly ExpenseMode[] = ["cheque", "bank_transfer"];
export const MODE_NAMES: Record<ExpenseMode, string> = { cash: "Cash", upi: "UPI", cheque: "Cheque", bank_transfer: "Bank transfer", card: "Card", online: "Online" };

export const MAX_TITLE = 120;
export const MAX_NOTE = 300;
export const MAX_REFERENCE = 40;
export const MAX_AMOUNT = 100_000_000;
export const EXPENSES_PER_PAGE = 50;
/** An expense may be written for a day this far before the session began (a bill of the last days of the old one). */
export const DAYS_BEFORE_SESSION = 30;
