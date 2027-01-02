/** The fee structure (docs/fees.md): each class's fees of a session, how the yearly fee is paid, and the school's fee reminder. */

/** The yearly fee (paid in instalments), a fee with a due date of its own, or one paid once at admission. */
export type FeeGroup = "yearly" | "separate" | "admission";

/** How the yearly fee is paid. "anytime": no dates, the family pays when it likes, by the session's last day (2026-12-27, owner). */
export type PlanType = "monthly" | "quarterly" | "half_yearly" | "once" | "custom" | "anytime";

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
  /** The session these fees came along from when this one started ("2026-2027"), until somebody changes them. */
  sameAs: string | null;
}

/** Days before a due date, and days between reminders after it until the fee is paid; null = off. */
/** A late fine (2026-12-07, owner): so much for each day, month or year late, after days of grace, up to a most for one fee. */
export interface LateFine {
  per: "day" | "month" | "year";
  amount: number;
  graceDays: number;
  max: number | null;
}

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
  /** The school's late fine; null: off. */
  lateFine: LateFine | null;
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
/** How a receipt was paid as the server keeps it: "advance" is an earlier year's advance brought in (never typed). */
export type StoredMode = PaymentMode | "advance";
/** valid; pending: a cheque or a demand draft not cleared yet (counts nowhere); bounced: one that came back; cancelled. */
export type ReceiptStatus = "valid" | "pending" | "bounced" | "cancelled";
export type FeeShow = "all" | "due" | "late" | "paid" | "left";
/** Only the RTE students, the BPL ones, or either of the two. */
export type FeeMark = "rte" | "bpl" | "any" | "hosteler" | "tuition";
/** "moved": not paid in its session, moved into a later one where it is asked again (2026-12-27, owner). */
export type LineStatus = "paid" | "upcoming" | "due" | "late" | "moved";

export interface FeeYearRef {
  id: string;
  name: string;
  status: "active" | "closed" | "pending";
  startDate: string;
  endDate: string;
}

/** Which account a page shows: a student, and an earlier year when one is chosen. */
/**
 * A fee a concession can be on (2026-12-27, owner): a yearly fee of the class ("yearly:<name>", its part of the instalments by `share`), the
 * yearly fee as one ("yearly:*"), or another fee of the student by name ("fee:<name>"). `amount`: the whole of it this session.
 */
export interface ConcessionHead {
  key: string;
  name: string;
  kind: string;
  amount: number;
  share: number | null;
}
/** A fee a concession is on: for an amount, the rupees on it; for a percent, the concession's percent. */
export interface ConcessionPart {
  key: string;
  name: string;
  value: number;
}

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
  /** "fine": a late fine; "bus": a month of the bus fee; "previous": an earlier session's due moved in (all written by the software). */
  kind: FeeGroup | "own" | "fine" | "bus" | "previous";
  name: string;
  dueDate: string;
  amount: number;
  discount: number;
  off: number;
  net: number;
  paid: number;
  /** What of the paid the student's advance paid (2026-12-27, owner: the page says "from advance"). */
  fromAdvance?: number;
  /** What of it was not paid in this session and moved into a later one. */
  moved?: number;
  due: number;
  status: LineStatus;
  optional: boolean;
  /** A late fine the cashier put on by hand: who did (the school sees it, a family never). */
  addedBy: string | null;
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
  mode: StoredMode;
  reference: string | null;
  amount: number;
  off: number;
  note: string | null;
  status: ReceiptStatus;
  /** A cheque or a demand draft: waiting, cleared or bounced, and on which day by whom. */
  clearance: { status: "pending" | "cleared" | "bounced"; on: string | null; by: string | null } | null;
  /** "carried": an earlier year's advance brought into this year. */
  source: "entry" | "upload" | "carried";
  /** Its money on no fee, kept as advance. */
  advance: number;
  receivedBy: string;
  createdAt: string;
  /** `fromAdvance`: put on this fee later, from the receipt's advance. `left`: what is still due on that fee right after this receipt. */
  lines: { name: string; amount: number; off: number; fromAdvance?: boolean; left: number }[];
  /** The session right after this payment (a later payment never changes it): paid and due so far, the advance, what is due now, what comes next. */
  after: { paid: number; due: number; advance: number; now: number; next: { date: string; amount: number; names: string[] } | null };
  cancelled: CancelNote | null;
}

export interface FeeRefund {
  id: string;
  /** The voucher's number, "RF/2026-2027/A12/1". */
  number: string;
  paidOn: string;
  mode: StoredMode;
  reference: string | null;
  amount: number;
  note: string;
  /** The part of it taken from the advance. */
  fromAdvance: number;
  /** An advance moved into a later year (no money left the school). */
  moved: boolean;
  by: string;
  status: "valid" | "cancelled";
  cancelled: CancelNote | null;
}

/** What a percent discount is taken of: the whole yearly fee, or what is left of it to pay (2026-12-07, owner). */
export type DiscountOn = "total" | "left";

/** What the school said about a student's special fees that came from the session before: nothing yet, kept, the class's fees instead, or changed by hand. */
export type SpecialFeesState = "waiting" | "kept" | "stopped" | "changed";
export interface SpecialFeesReview {
  /** The session they came from. */
  from: string;
  state: SpecialFeesState;
  by: string | null;
  at: string | null;
}
/** A student with own fees, a concession or own payment days (Fees > Special fees). "running": given this session, nothing to decide yet. */
export interface SpecialFeesStudent extends Omit<SpecialFeesReview, "state"> {
  state: SpecialFeesState | "running";
  studentId: string;
  name: string;
  admissionNumber: string;
  classId: string;
  classLabel: string;
  /** The fees themselves were written for the student. */
  own: boolean;
  /** `on`: the fees it is taken off. */
  concession: { mode: "percent" | "amount"; value: number; on: string[]; reason: string; by: string } | null;
  /** The family's own days for the yearly fee. */
  days: string[];
  /** What the class asks for the session, without the bus and earlier dues (null: it has no fees yet), and what this student is asked. */
  classTotal: number | null;
  total: number;
  /** Joined in the middle of the session the fees came from: they may have been for a part of the year. */
  joinedOn: string | null;
}
export interface SpecialFees {
  year: { id: string; name: string } | null;
  items: SpecialFeesStudent[];
  decided: SpecialFeesStudent[];
  /** Given in this session (2027-01-02); missing from an older server. */
  running?: SpecialFeesStudent[];
}
/** `was`: what the screen showed as decided, so an answer somebody gave meanwhile stands. */
export interface SpecialFeesDecision {
  studentIds: string[];
  keep: boolean;
  was: Exclude<SpecialFeesState, "changed">;
}
export interface SpecialFeesAnswer extends SpecialFees {
  done: number;
  /** Who was left as they were, and why. */
  left: { studentId: string; name: string; why: string }[];
}
/** A teacher or staff member who can sign in; `chosen`: they may decide on special fees too. */
export interface FeeConfirmer {
  userId: string;
  name: string;
  role: string;
  chosen: boolean;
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
  /** What the family is still asked for over every session; a fee of another session says which. */
  coming: { due: number; now: number; next: { date: string; amount: number; names: string[] } | null; cheques: { number: string; amount: number; mode: string }[] };
  today: string;
  classId: string;
  type: StudentType;
  custom: boolean;
  /** The class's yearly fee, on days of the family's own. Optional, like `review`: an older server. */
  ownDays?: boolean;
  /** Their special fees came from an earlier session; null when they have none, and for a parent. */
  review?: SpecialFeesReview | null;
  /** The school's late-fine rule (null: none): the Collect fee window starts its late fee from it. */
  lateFine: LateFine | null;
  /** `on`: a percent of the whole yearly fee, or of what was left of it (`of`) on the day it was given. */
  discount: {
    mode: "percent" | "amount";
    value: number;
    on: DiscountOn;
    of: number | null;
    /** The fees a concession is on (for an amount, the rupees on each); null: an older discount, on the yearly fee. Optional: an older server. */
    parts?: ConcessionPart[] | null;
    /** The earlier session it was brought from (a concession goes on into the next session by itself). */
    from?: string | null;
    reason: string;
    amount: number;
    by: string;
    at: string;
  } | null;
  /** The fees a concession can be given on (the Concession window). Optional: not in the parent's view. */
  concessionHeads?: ConcessionHead[];
  optional: { itemId: string; name: string; amount: number; dueDate: string | null; chosen: boolean; locked: boolean }[];
  lines: FeeLine[];
  /** received: money counted; advance: paid and on no fee yet; pending: cheques not cleared yet. */
  totals: { total: number; discount: number; paid: number; due: number; dueNow: number; late: number; refunded: number; received: number; advance: number; pending: number; moved?: number };
  /** What this session left unpaid and moved into a later one ("Moved to 2027-2028"). */
  moves?: { to: string; amount: number; at: string }[];
  onceOffer: { percent: number; lastDay: string; yearly: number; off: number; pay: number } | null;
  payments: FeePayment[];
  refunds: FeeRefund[];
  settlement: { total: number; note: string; by: string; at: string } | null;
  /** Late fines the school let go: the fee each was on. */
  waivedFines: { lineId: string; reason: string; by: string; at: string }[];
  /** The bus fee chosen (lines of kind "bus"): so much a month for some months, or once for the year. */
  bus: BusFee | null;
  /** The route and stop the student rides (Transport), with the stop's monthly fee when it has one. Optional: not in the parent's view. */
  busStop?: { route: string; stop: string | null; fee: number | null } | null;
  /** Other active students who share a parent with this one: the sibling discount is offered. Optional: not in the parent's view. */
  siblings?: { id: string; name: string; classLabel: string | null }[];
  /** A child or relative of the school's own teacher or staff member (from the student's details). Optional: not in the parent's view. */
  staffWard?: { personId: string; kind: "teacher" | "staff"; name: string; relation: "child" | "relative" } | null;
}

export interface BusFee {
  way: "months" | "year";
  amount: number;
  /** "2026-04" */
  months: string[];
  dueDate: string | null;
}
export type BusBody = { bus: { way: "months"; amount: number; months: string[] } | { way: "year"; amount: number; dueDate: string } | null };

export interface PaymentBody {
  amount: number;
  paidOn: string;
  mode: PaymentMode;
  reference: string | null;
  note?: string | null;
  once?: boolean;
  yearId?: string;
  /** One per Collect fee window: sent again after a failure, the server gives back the same receipt instead of a second one. */
  key?: string;
  /** Keep what is over what is owed as the student's advance. */
  advance?: boolean;
  /** A late fee for one fee (its line id), added with this payment: it becomes a fee of its own and is paid by the same receipt. */
  lateFee?: { lineId: string; amount: number };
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
