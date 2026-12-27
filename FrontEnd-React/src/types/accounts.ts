/** The accountant's desk (docs/accounts.md): papers to share, expenses and vendors, salary, and the day book. */

export type PaperKind = "fee-receipt" | "fee-bill" | "fee-total" | "refund-voucher" | "salary-slip" | "expense-voucher" | "event-receipt" | "subscription-receipt";

/** The link that opens a paper without signing in, and whether the parents were told in their app. */
export interface SharedPaper {
  url: string;
  expiresAt: string;
  fileName: string;
  told: number;
}

/** The number a WhatsApp message went to. */
export interface SentOnWhatsApp {
  mobile: string;
}

// ---- Expenses ---------------------------------------------------------------------------------------------------------------------------
export type ExpenseMode = "cash" | "upi" | "cheque" | "bank_transfer" | "card" | "online";

export interface Expense {
  id: string;
  number: string;
  date: string;
  head: string;
  title: string;
  vendorId: string | null;
  vendorName: string | null;
  amount: number;
  mode: ExpenseMode;
  reference: string | null;
  billNumber: string | null;
  note: string | null;
  createdBy: string;
  status: "valid" | "cancelled";
  cancelled: { at: string; by: string; reason: string } | null;
}

export interface ExpenseList {
  year: { id: string; name: string } | null;
  items: Expense[];
  total: number;
  page: number;
  hasMore: boolean;
  spent: number;
  count: number;
  byHead: { head: string; amount: number; count: number }[];
}

export interface ExpenseQuery {
  from?: string;
  to?: string;
  head?: string;
  vendorId?: string;
  mode?: string;
  q?: string;
  show?: "valid" | "cancelled" | "all";
  page?: number;
}

export interface ExpenseBody {
  date: string;
  head: string;
  title: string;
  vendorId?: string;
  amount: number;
  mode: ExpenseMode;
  reference?: string;
  billNumber?: string;
  note?: string;
}

export interface ExpenseOptions {
  heads: string[];
  modes: ExpenseMode[];
  vendors: { id: string; name: string }[];
}

export interface Vendor {
  id: string;
  name: string;
  mobile: string | null;
  address: string | null;
  gstin: string | null;
  note: string | null;
  active: boolean;
  paid?: number;
  bills?: number;
}

export interface VendorBody {
  name: string;
  mobile?: string;
  address?: string;
  gstin?: string;
  note?: string;
}

// ---- Salary -----------------------------------------------------------------------------------------------------------------------------
export type PersonType = "teacher" | "staff";
export type PayMode = "cash" | "bank_transfer" | "upi" | "cheque";

export interface SalaryLine {
  name: string;
  amount: number;
}
export interface DeductionRule {
  name: string;
  kind: "amount" | "percent";
  value: number;
}

export interface SalaryStructure {
  basic: number;
  allowances: SalaryLine[];
  deductions: DeductionRule[];
  paidLeaves: number;
  gross: number;
  updatedBy: string;
  updatedAt: string;
}
export interface SalaryStructureBody {
  basic: number;
  allowances: SalaryLine[];
  deductions: DeductionRule[];
  paidLeaves: number;
}

export interface PayPersonRef {
  type: PersonType;
  id: string;
  name: string;
  post: string;
  employeeCode: string | null;
}

export interface PayPerson extends PayPersonRef {
  working: boolean;
  salary: SalaryStructure | null;
  /** Sent when a month is asked for: its salary if given, and whether it may be given. */
  paid?: PaidSalary | null;
  canPay?: boolean;
}
export interface PaidSalary {
  /** The latest payment: the one Undo takes back. */
  id: string;
  /** Everything given for the month, and what the latest payment was. */
  amount: number;
  last: number;
  /** What is still to be given; 0 when the month is done. */
  left: number;
  on: string;
  mode: PayMode;
  reference: string | null;
  by: string;
  /** Null when its 24 hours are over (or it was paid on a salary slip). */
  undoUntil: string | null;
  /** Whether you can undo it now: within the 24 hours, or at any time for the school admin. */
  canUndo: boolean;
}
/** A salary given to the signed-in person, on My salary (no slip). */
export interface GivenSalary {
  id: string;
  number: string;
  month: string;
  amount: number;
  on: string;
  mode: PayMode;
  reference: string | null;
}
export interface PayMonthState {
  month: string;
  /** The first and last month salary can be given for. */
  first: string;
  last: string;
  paid: { people: number; amount: number };
  due: { people: number; amount: number };
  /** The latest Pay all you can still undo. */
  batch: { id: string; people: number; amount: number; undoUntil: string | null } | null;
}
/** What the school pays in a month: the gross of everyone working who has a salary set (never narrowed by the list's search). */
export interface PayTotal {
  people: number;
  monthly: number;
}
export interface PayPeople {
  items: PayPerson[];
  withSalary: number;
  without: number;
  totals: { teachers: PayTotal; staff: PayTotal; all: PayTotal };
  month?: PayMonthState;
}
export interface GiveSalaryBody extends PayBody {
  month: string;
  /** Not sent by Pay all: then everyone left is paid. */
  /** `final`: the amount is less than what is left, and nothing more is to be paid. */
  people?: { type: PersonType; id: string; amount?: number; final?: boolean }[];
}
export interface PayPersonDetail {
  person: PayPersonRef;
  salary: SalaryStructure | null;
}

export interface Payslip {
  id: string;
  number: string;
  month: string;
  person: PayPersonRef;
  daysInMonth: number;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  notEmployedDays: number;
  paidLeaves: number;
  unpaidDaysOverride: number | null;
  unpaidDays: number;
  basic: number;
  allowances: SalaryLine[];
  gross: number;
  lossOfPay: number;
  deductions: SalaryLine[];
  deducted: number;
  adjustments: SalaryLine[];
  net: number;
  note: string | null;
  status: "draft" | "paid";
  paid: { on: string; mode: PayMode; reference: string | null; by: string } | null;
  reopened: { at: string; by: string; reason: string }[];
}

export interface PayMonth {
  month: string;
  items: Payslip[];
  totals: { slips: number; gross: number; net: number; paid: number; toPay: number; paidCount: number; draftCount: number };
}
export interface PayMonthMade extends PayMonth {
  made: number;
  updated: number;
  kept: number;
  without: string[];
}

export interface PayBody {
  paidOn: string;
  mode: PayMode;
  reference?: string;
}
export interface EditSlipBody {
  unpaidDays?: number | null;
  adjustments?: SalaryLine[];
  note?: string;
}

// ---- Day book ---------------------------------------------------------------------------------------------------------------------------
export interface DayBookEntry {
  date: string;
  type: "fee" | "refund" | "expense" | "salary" | "event";
  number: string;
  title: string;
  detail: string;
  mode: string;
  in: number;
  out: number;
  paper: { kind: PaperKind; id: string; sub?: string } | null;
  by: string;
}
export interface DayBook {
  from: string;
  to: string;
  /** events: money of events and functions, apart from fees (2026-12-07). */
  totals: { fees: number; events: number; refunds: number; expenses: number; salary: number; in: number; out: number; net: number };
  byMode: { mode: string; label: string; in: number; out: number }[];
  cashInHand: number;
  entries: DayBookEntry[];
  truncated: boolean;
  count: number;
}
export interface MoneySummary {
  from: string;
  to: string;
  totals: DayBook["totals"];
  collectedBy: { name: string; amount: number }[];
  expensesByHead: { head: string; amount: number; count: number }[];
  byMode: DayBook["byMode"];
  months: { month: string; in: number; out: number; net: number }[];
}
