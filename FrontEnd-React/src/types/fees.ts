/** The fee structure (docs/fees.md): each class's fees of a session, how the yearly fee is paid, and the school's fee reminder. */

/** The yearly fee (paid in instalments), a fee with a due date of its own, or one paid once at admission. */
export type FeeGroup = "yearly" | "separate" | "admission";

/** How the yearly fee is paid. */
export type PlanType = "monthly" | "quarterly" | "half_yearly" | "once" | "custom";

export interface FeeItem {
  id: string;
  name: string;
  group: FeeGroup;
  /** Rupees a new student pays: for the whole year (yearly), or on its date or at admission. 0 = nothing. */
  amount: number;
  /** The same for an old student (one who was already in the school). */
  oldAmount: number;
  /** A separate fee's due date, "2026-09-15". */
  dueDate: string | null;
  /** A separate fee only some students take. */
  optional: boolean;
  /** An admission fee given back when the child leaves. */
  refundable: boolean;
  /** The section of the page it is in. */
  sectionId: string;
}

/** A section of the fee structure page: the school names, adds, orders and removes them; `kind` says how what is in it is paid. */
export interface FeeSection {
  id: string;
  name: string;
  kind: FeeGroup | "plan";
}

export interface Instalment {
  dueDate: string;
  amount: number;
}

export interface FeePlan {
  type: PlanType;
  /** What the school wrote (a new student's), with an old student's share of each date beside it. */
  instalments: (Instalment & { oldAmount: number })[];
  total: number;
  /** False when the school's own amounts no longer add up to the yearly fee. */
  matches: boolean;
}

export interface FullPayDiscount {
  percent: number;
  /** The last day it may be taken, "2026-04-30". */
  lastDay: string;
  /** The yearly fees it takes off; empty = every one. */
  itemIds: string[];
  itemNames: string[];
  /** Rupees taken off, for a new student and for an old one. */
  off: number;
  oldOff: number;
  /** The yearly fee after it. */
  yearly: number;
  oldYearly: number;
  newStudent: number;
  existingStudent: number;
}

export interface ClassFees {
  id: string;
  name: string;
  department: string | null;
  items: FeeItem[];
  /** `yearly` and `newStudent` are a new student's; `oldYearly` and `existingStudent` an old one's. */
  totals: { yearly: number; oldYearly: number; newStudent: number; existingStudent: number; optional: number; refundable: number };
  plan: FeePlan | null;
  fullPay: FullPayDiscount | null;
  /** When the class's fees were last changed (ISO), and by whom; null for a class never set. */
  updatedAt: string | null;
  updatedBy: string | null;
}

/** Days before a due date, and days between reminders after it until the fee is paid; null = off. */
export interface FeeReminder {
  beforeDays: number | null;
  everyDays: number | null;
}

export interface FeeStructure {
  year: { id: string; name: string; status: "active" | "closed" | "pending"; startDate: string; endDate: string } | null;
  /** The school's sections, in the order of the page. */
  sections: FeeSection[];
  classes: ClassFees[];
  reminder: FeeReminder;
}

/** A fee as it is sent; without a section it goes to (or stays in) the section of its kind. */
export type FeeItemBody = Omit<FeeItem, "id" | "sectionId"> & { sectionId?: string };
/** A section as it is saved: one without an id is new. */
export type FeeSectionBody = Omit<FeeSection, "id"> & { id?: string };
export type FullPayBody = Pick<FullPayDiscount, "percent" | "lastDay" | "itemIds">;
export type FeePlanBody = { type: PlanType; instalments: Instalment[] };

/**
 * The fees of a student who is leaving (GET /students/:id/leaving): the months they can be charged ("2026-04"), what the months up to the one
 * chosen come to, and what is paid and still owed.
 */
export type LeavingPreview =
  | { hasFees: false; earlierDue: number }
  | {
      hasFees: true;
      year: { id: string; name: string };
      months: string[];
      upTo: string;
      monthsCharged: number;
      sessionMonths: number;
      parts: { name: string; amount: number }[];
      /** The final fee worked out from the months; the school may write another. */
      suggested: number;
      paid: number;
      refunded: number;
      /** What is still due of this year as the account stands. */
      currentDue: number;
      earlierDue: number;
    };

/** What is sent about fees while a student is made inactive or transferred. */
export interface LeaveFees {
  finalFee?: number;
  upTo?: string;
  /** What was paid over the final fee is given back now. */
  refund?: { mode: PaymentMode; reference: string | null };
  /** Why they leave with fees due (the school admin only). */
  duesReason?: string;
}

/** A student the server says still owes fees (409 FEES_DUE). */
export interface OwingStudent {
  studentId: string;
  name: string;
  due: number;
}

/** Student fees (docs/fees.md): each student's fees for a session, receipts, and what the school changes. */
export type StudentType = "new" | "old";
export type PaymentMode = "cash" | "upi" | "cheque" | "dd" | "card" | "online";
export type FeeShow = "all" | "due" | "late" | "paid" | "left";
export type LineStatus = "paid" | "upcoming" | "due" | "late";

export interface FeeYearRef {
  id: string;
  name: string;
  status: "active" | "closed" | "pending";
  startDate: string;
  endDate: string;
}

/** Which account a page shows: a student, and an earlier year when one is chosen. */
export interface AccountView {
  studentId: string;
  yearId?: string;
}

export interface StudentFeeRow {
  studentId: string;
  name: string;
  admissionNumber: string;
  classId: string;
  classLabel: string;
  /** null for a student with no fees this year (only earlier dues). */
  type: StudentType | null;
  custom: boolean;
  total: number;
  paid: number;
  due: number;
  dueNow: number;
  late: number;
  /** Still unpaid from earlier years. */
  previousDue: number;
  left: boolean;
  guardian: { name: string; mobile: string | null } | null;
}

export interface FeeClassTotals {
  id: string;
  name: string;
  students: number;
  total: number;
  paid: number;
  due: number;
  dueNow: number;
}

export interface StudentFeeList {
  year: FeeYearRef | null;
  today: string;
  summary: { total: number; paid: number; due: number; dueNow: number; late: number; today: number; students: number; previousDue: number };
  classes: FeeClassTotals[];
  /** The students, for a class, a search or a filter; null for the class-wise view. */
  items: StudentFeeRow[] | null;
  count: number;
  page: number;
  pageSize: number;
}

export interface FeeLine {
  id: string;
  kind: FeeGroup | "own";
  name: string;
  dueDate: string;
  amount: number;
  discount: number;
  off: number;
  net: number;
  paid: number;
  due: number;
  status: LineStatus;
  optional: boolean;
}

export interface CancelNote {
  at: string;
  by: string;
  reason: string;
}

export interface FeePayment {
  id: string;
  number: string;
  paidOn: string;
  mode: PaymentMode;
  reference: string | null;
  amount: number;
  off: number;
  note: string | null;
  status: "valid" | "cancelled";
  receivedBy: string;
  createdAt: string;
  lines: { name: string; amount: number; off: number }[];
  cancelled: CancelNote | null;
}

export interface FeeRefund {
  id: string;
  paidOn: string;
  mode: PaymentMode;
  reference: string | null;
  amount: number;
  note: string;
  by: string;
  status: "valid" | "cancelled";
  cancelled: CancelNote | null;
}

export interface FeeAccount {
  student: {
    id: string;
    name: string;
    admissionNumber: string;
    classLabel: string | null;
    status: "active" | "inactive";
    admissionDate: string;
    guardians: { name: string; relation: string; mobile: string | null }[];
  };
  school: { name: string; address: string | null; phone: string | null; email: string | null; board: string | null; affiliationNumber: string | null; logoUrl: string };
  year: FeeYearRef;
  /** Every year this student has fees in, newest first, with what is still unpaid. */
  years: { id: string; name: string; due: number }[];
  today: string;
  classId: string;
  type: StudentType;
  custom: boolean;
  discount: { mode: "percent" | "amount"; value: number; reason: string; amount: number; by: string; at: string } | null;
  optional: { itemId: string; name: string; amount: number; dueDate: string | null; chosen: boolean; locked: boolean }[];
  lines: FeeLine[];
  totals: { total: number; discount: number; paid: number; due: number; dueNow: number; late: number; refunded: number };
  onceOffer: { percent: number; lastDay: string; yearly: number; off: number; pay: number } | null;
  payments: FeePayment[];
  refunds: FeeRefund[];
  settlement: { total: number; note: string; by: string; at: string } | null;
}

export interface PaymentBody {
  amount: number;
  paidOn: string;
  mode: PaymentMode;
  reference: string | null;
  note?: string | null;
  once?: boolean;
  yearId?: string;
}

export interface OwnLineBody {
  id?: string;
  name: string;
  dueDate: string;
  amount: number;
}

export interface UploadRow {
  row: number;
  admissionNumber: string;
  amount: string;
  paidOn: string;
  mode: string;
  reference: string;
  note: string;
}

export interface CheckedUploadRow {
  row: number;
  admissionNumber: string;
  studentId: string | null;
  name: string | null;
  classLabel: string | null;
  amount: number | null;
  paidOn: string | null;
  mode: PaymentMode | null;
  reference: string | null;
  note: string | null;
  status: "ready" | "already" | "problem";
  problem: string | null;
  raw: UploadRow;
}

export interface UploadRead {
  fileName: string;
  rows: CheckedUploadRow[];
  counts: { ready: number; already: number; problems: number };
}

export interface UploadResult {
  added: number;
  skipped: number;
  failed: { row: number; message: string }[];
  amount: number;
}
