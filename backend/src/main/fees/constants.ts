/**
 * Where a fee belongs: `yearly` (the yearly fee, paid in instalments), `separate` (a fee with a due date of its own: an exam fee), `admission`
 * (paid once by a new student).
 */
export const FEE_GROUPS = ["yearly", "separate", "admission"] as const;
export type FeeGroup = (typeof FEE_GROUPS)[number];

/**
 * The sections of the fee structure page. The school names them, adds its own, orders and removes them; a section's `kind` says how what is
 * in it is paid: a group of fees, or `plan` (the instalments of the yearly fee, at most one). Fees of every `yearly` section are paid in the
 * same instalments.
 */
export const SECTION_KINDS = [...FEE_GROUPS, "plan"] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];
export interface FeeSection {
  id: string;
  name: string;
  kind: SectionKind;
}
/**
 * What a school that has not changed them gets; their ids are the kind's own name. In the order the owner asked for (2026-12-07): what is
 * paid at admission first, then the yearly fee and how it is paid, the separate fees last.
 */
export const DEFAULT_SECTIONS: readonly FeeSection[] = [
  { id: "admission", name: "At admission", kind: "admission" },
  { id: "yearly", name: "Yearly fee", kind: "yearly" },
  { id: "plan", name: "How the yearly fee is paid", kind: "plan" },
  { id: "separate", name: "Separate fees", kind: "separate" },
];
export const MAX_SECTIONS = 12;
export const MAX_SECTION_NAME = 40;

/**
 * How a school says the yearly fee is paid. It names the choice; the instalments themselves (dates and amounts) are what is kept. "anytime"
 * (2026-12-27, owner: "koi fix date nahi, parent jab aaye jitna de, session ke andar"): one instalment of the whole yearly fee on the
 * session's last day, which the server writes itself; nothing of it is due or late before then.
 */
export const PLAN_TYPES = ["monthly", "quarterly", "half_yearly", "once", "custom", "anytime"] as const;
export type PlanType = (typeof PLAN_TYPES)[number];

/** The most fees one class may have. */
export const MAX_ITEMS = 40;
export const MAX_INSTALMENTS = 12;
/** The most one fee may be, in rupees (ten lakh): a typing mistake of an extra zero is caught. */
export const MAX_AMOUNT = 1_000_000;
export const MAX_NAME = 60;
export const MAX_CLASSES_AT_ONCE = 60;

/** The fee reminder's days, and what a school that has not chosen gets: 5 days before the due date, then every 7 days until paid. */
export const MAX_REMINDER_DAYS = 30;
export const DEFAULT_REMINDER = { beforeDays: 5, everyDays: 7 } as const;

/** Student fees (docs/fees.md). "own" is a fee the school wrote for one student. */
/**
 * "fine": a late fine on a fee; "bus": a month of the bus fee (2026-12-07, owner); "previous": what an earlier session left unpaid, moved into
 * this one (2026-12-27, owner). The software writes all three; Change fees leaves them alone.
 */
export const LINE_KINDS = [...FEE_GROUPS, "own", "fine", "bus", "previous"] as const;
export const SYSTEM_KINDS: readonly string[] = ["fine", "bus", "previous"];
/** A class's fee has an amount for a new student and one for an old one (0: that student does not pay it). */
export const STUDENT_TYPES = ["new", "old"] as const;
export type StudentType = (typeof STUDENT_TYPES)[number];

/** A fee's amount for old students. One saved with none is the same as for new students, and nothing at admission. */
export const oldAmountOf = (fee: { group: FeeGroup; amount: number; oldAmount?: number | null }) => fee.oldAmount ?? (fee.group === "admission" ? 0 : fee.amount);
export const PAYMENT_MODES = ["cash", "upi", "cheque", "dd", "card", "online"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export const MODE_LABELS: Record<StoredMode, string> = { cash: "Cash", upi: "UPI", cheque: "Cheque", dd: "Demand draft", card: "Card", online: "Online transfer", advance: "Advance" };
/** How a receipt can be paid as stored: "advance" is an earlier year's advance brought into this year (never typed, never new money). */
export const STORED_MODES = [...PAYMENT_MODES, "advance"] as const;
export type StoredMode = (typeof STORED_MODES)[number];
/** Paid by cheque or demand draft: counted only when the school marks it cleared (2026-12-07, owner). */
export const CLEARED_LATER: readonly PaymentMode[] = ["cheque", "dd"];
export const startCapital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** What waits to be cleared, in words: "cheque", "demand draft" or both (`many` for a list's heading). */
export const waitingWords = (modes: readonly string[], many = false) => {
  const s = many ? "s" : "";
  if (!modes.includes("dd")) return `cheque${s}`;
  return modes.includes("cheque") ? `cheque${s} and demand draft${s}` : `demand draft${s}`;
};
/**
 * Fees the software writes once for something that happened in a session (kind "own"): they never go on into the next one
 * (services/carriedFees.ts).
 */
export const BOUNCE_CHARGES = { cheque: "Cheque bounce charge", dd: "Demand draft bounce charge" } as const;
export const GIVEN_BACK = "Money given back earlier";
/** Reasons and notes, cheque and transaction numbers. */
export const MAX_NOTE = 200;
export const MAX_REFERENCE = 60;
/** The fees a school may write for one student. */
export const MAX_OWN_LINES = 60;
/** A payment may be dated up to a year before the session (money taken in advance, old records). */
export const PAY_DAYS_BEFORE_SESSION = 365;
export const STUDENTS_PER_PAGE = 50;
/** Rows of one upload of paid fees. */
export const MAX_UPLOAD_ROWS = 2000;
/** Students marked new or old at once. */
export const MAX_AT_ONCE = 500;

/**
 * An amount split into `count` instalments: equal whole rupees, the last one taking what is left over (21,001 in four is 5,250, 5,250, 5,250 and
 * 5,251). The frontend splits the same way (utils/fees.ts).
 */
export function equalSplit(total: number, count: number): number[] {
  const paise = Math.round(total * 100);
  const step = paise >= count * 100 ? 100 : 1;
  const each = Math.floor(paise / count / step) * step;
  return Array.from({ length: count }, (_, i) => (i < count - 1 ? each : paise - each * (count - 1)) / 100);
}
