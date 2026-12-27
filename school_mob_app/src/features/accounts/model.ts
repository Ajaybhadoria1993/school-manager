/** What the three money forms of the app ask, and the server's words for what is missing (docs/accounts.md). */
import { rupees } from '@/features/pages/format';

export interface Choice {
  id: string;
  label: string;
}

/** How fees are taken (the server's PAYMENT_MODES). */
export const FEE_MODES: Choice[] = [
  { id: 'cash', label: 'Cash' },
  { id: 'upi', label: 'UPI' },
  { id: 'cheque', label: 'Cheque' },
  { id: 'dd', label: 'Demand draft' },
  { id: 'card', label: 'Card' },
  { id: 'online', label: 'Online transfer' },
];

export const EXPENSE_MODES: Choice[] = [
  { id: 'cash', label: 'Cash' },
  { id: 'upi', label: 'UPI' },
  { id: 'cheque', label: 'Cheque' },
  { id: 'bank_transfer', label: 'Bank transfer' },
  { id: 'card', label: 'Card' },
  { id: 'online', label: 'Online' },
];

export const PAY_MODES: Choice[] = [
  { id: 'cash', label: 'Cash' },
  { id: 'bank_transfer', label: 'Bank transfer' },
  { id: 'upi', label: 'UPI' },
  { id: 'cheque', label: 'Cheque' },
];

export type Problems = Record<string, string | undefined>;

/** Rupees typed in a box: a positive number with at most two decimals, or null. */
export function amountOf(text: string): number | null {
  const n = Number(text.trim());
  return text.trim() !== '' &&
    Number.isFinite(n) &&
    n > 0 &&
    // With a tolerance: 19.99 * 100 is 1998.9999999999998 to a computer.
    Math.abs(n * 100 - Math.round(n * 100)) < 1e-6
    ? n
    : null;
}

/** A cheque, a demand draft or a bank transfer is known by its number. */
const NEEDS_NUMBER = ['cheque', 'dd', 'bank_transfer'];

export interface MoneyBoxes {
  amount: string;
  day: string;
  mode: string;
  reference: string;
}

/** The checks every money form shares: amount, day (not in the future) and the number a cheque or transfer needs. */
export function checkMoney(
  b: MoneyBoxes,
  today: string,
  what = 'amount',
): Problems {
  const out: Problems = {};
  if (b.amount.trim() === '') {
    out.amount = `Enter the ${what}`;
  } else if (amountOf(b.amount) === null) {
    out.amount = 'Enter an amount above 0, with at most 2 decimals';
  }
  if (!b.day) {
    out.day = 'Choose the day';
  } else if (b.day > today) {
    out.day = 'The day cannot be in the future';
  }
  if (!b.mode) {
    out.mode = 'Choose how it was paid';
  } else if (NEEDS_NUMBER.includes(b.mode) && !b.reference.trim()) {
    out.reference =
      b.mode === 'cheque'
        ? 'Enter the cheque number'
        : b.mode === 'dd'
        ? 'Enter the demand draft number'
        : 'Enter the transaction number';
  }
  return out;
}

export const receiptWords = (name: string, amount: number) =>
  `Fee received for ${name}: ${rupees(amount)}`;

// ---- a student's fee account (GET /fees/students/:id), as the phone uses it (docs/fees.md) ----------------------------------------------------

export interface FeeLine {
  id: string;
  /** "fine": a late fine; "bus": a month of the bus fee (both written by the software). */
  kind: string;
  name: string;
  dueDate: string;
  /** Before the discount; `off` is what the once-a-year discount took of it. */
  amount: number;
  off: number;
  net: number;
  paid: number;
  due: number;
  /** "moved": not paid in its session, moved into the next one (2026-12-27, owner). */
  status: 'paid' | 'upcoming' | 'due' | 'late' | 'moved';
  /** What of it was moved into the next session. */
  moved?: number;
  /** What of the paid the student's advance paid (2026-12-27, owner). */
  fromAdvance?: number;
  /** A late fine written by hand: who added it (the admin sees it; never on the receipt, never for a parent). */
  addedBy?: string | null;
}

export interface FeePayment {
  id: string;
  number: string;
  paidOn: string;
  mode: string;
  reference: string | null;
  amount: number;
  /** pending: a cheque or a demand draft not cleared yet (counts nowhere). */
  status: 'valid' | 'pending' | 'bounced' | 'cancelled';
  /** "carried": an earlier year's advance brought into this year (not cancelled here). */
  source?: 'entry' | 'upload' | 'carried';
  receivedBy?: string;
  cancelled?: { reason: string; by: string } | null;
  /** What each fee still owed right after this receipt. */
  lines?: { name: string; amount: number; left: number }[];
}

/** Money given back to the family. */
export interface FeeRefund {
  id: string;
  /** The voucher's number. */
  number: string;
  paidOn: string;
  mode: string;
  amount: number;
  note: string;
  moved?: boolean;
  cancelled: { reason: string; by: string } | null;
}

export interface FeeAccount {
  student: {
    id: string;
    name: string;
    classLabel: string | null;
    /** "inactive": they have left. */
    status?: 'active' | 'inactive';
    guardians: { name: string; mobile: string | null }[];
  };
  year: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    /** "closed": a year that is over only takes payments. */
    status?: 'active' | 'closed' | 'pending';
  };
  /** Every year this student has fees in, with what is still unpaid. */
  years?: { id: string; name: string; due: number }[];
  type: 'new' | 'old';
  /** They have fees of their own: a change of the class fees does not touch them. */
  custom: boolean;
  optional: {
    itemId: string;
    name: string;
    amount: number;
    chosen: boolean;
    locked: boolean;
  }[];
  refunds?: FeeRefund[];
  settlement?: { total: number; note: string; by: string } | null;
  busStop?: { route: string; stop: string | null; fee: number | null } | null;
  today: string;
  totals: {
    total: number;
    discount: number;
    paid: number;
    due: number;
    dueNow: number;
    late: number;
    advance: number;
    pending: number;
    received?: number;
    refunded?: number;
    moved?: number;
  };
  /** What this session left unpaid and moved into the next one. */
  moves?: { to: string; amount: number; at: string }[];
  lines: FeeLine[];
  payments: FeePayment[];
  /** The school's late-fine rule (an amount for a day, month or year, after days of grace); null when there is none. */
  lateFine?: {
    per: 'day' | 'month' | 'year';
    amount: number;
    graceDays: number;
    max: number | null;
  } | null;
  waivedFines?: { lineId: string }[];
  discount: {
    mode: 'percent' | 'amount';
    value: number;
    on?: 'total' | 'left';
    /** The fees a concession is on (2026-12-27); null: an older discount, on the yearly fee. */
    parts?: { key: string; name: string; value: number }[] | null;
    reason: string;
    amount: number;
  } | null;
  onceOffer: {
    percent: number;
    lastDay: string;
    off: number;
    pay: number;
  } | null;
  bus?: {
    way: 'months' | 'year';
    amount: number;
    months: string[];
    dueDate?: string | null;
  } | null;
  siblings?: { id: string; name: string; classLabel: string | null }[];
  staffWard?: {
    name: string;
    kind: 'teacher' | 'staff';
    relation: 'child' | 'relative';
  } | null;
}

/** Money in paise, so a sum is never a paisa out. */
const toP = (rupee: number) => Math.round(rupee * 100);
const toR = (paise: number) => paise / 100;

/** A cheque or a demand draft counts only when the school marks it cleared (2026-12-07, owner). */
export const CLEARED_LATER = ['cheque', 'dd'];
/** What waits to be cleared, in words: "cheque", "demand draft" or both. */
export const waitingWords = (modes: readonly string[]) => {
  if (!modes.includes('dd')) {
    return 'cheque';
  }
  return modes.includes('cheque') ? 'cheque and demand draft' : 'demand draft';
};
/** The same, for the receipts of an account that are still waiting. */
export const waitingIn = (payments: readonly FeePayment[]) =>
  waitingWords(payments.filter(p => p.status === 'pending').map(p => p.mode));

/**
 * One per Collect fee screen: the same payment sent again (the network failed, Save pressed again) gives back the same receipt
 * instead of a second one. The server takes 16-64 letters, digits and dashes.
 */
export function newPaymentKey(): string {
  let out = Date.now().toString(36);
  while (out.length < 32) {
    out += Math.floor(Math.random() * 36).toString(36);
  }
  return out;
}

/**
 * What the amount typed does: how much is still open to pay (what a cheque waiting covers, and the once-a-year discount, taken off), and
 * what is over it (kept as advance only when the school says so).
 */
export function payPlan(
  account: FeeAccount,
  amount: number | null,
  once: boolean,
  day: string,
) {
  const { totals, onceOffer } = account;
  const offer = onceOffer && day && day <= onceOffer.lastDay ? onceOffer : null;
  const useOnce = !!offer && once;
  const room = Math.max(
    0,
    toP(totals.due) -
      toP(totals.pending) -
      (useOnce && offer ? toP(offer.off) : 0),
  );
  const over =
    amount !== null && toP(amount) > room ? toR(toP(amount) - room) : 0;
  return {
    offer,
    useOnce,
    room: toR(room),
    over,
    tooMuch: `The amount is more than the ${rupees(toR(room))} still to pay${
      totals.pending > 0
        ? ` (${rupees(totals.pending)} is by a ${waitingIn(
            account.payments,
          )} not cleared yet)`
        : ''
    }`,
  };
}

/** The fees asked now: due on or before today, not paid in full (late fines and bus months are fees too). */
export const nowLines = (account: FeeAccount) =>
  account.lines.filter(l => l.due > 0 && l.dueDate <= account.today);

/** What the school should know before taking the money: a discount, an advance, a cheque waiting, a sibling, the staff's family. */
export function feeFacts(account: FeeAccount): string[] {
  const out: string[] = [];
  const d = account.discount;
  if (d) {
    // A concession on the fees chosen (website): "10% on Tuition fee, Exam fee", "Tuition fee ₹2,000, Exam fee ₹500".
    const what =
      d.parts && d.parts.length > 0
        ? d.mode === 'percent'
          ? `${d.value}% on ${d.parts.map(p => p.name).join(', ')}`
          : d.parts.map(p => `${p.name} ${rupees(p.value)}`).join(', ')
        : d.mode === 'percent'
          ? `${d.value}%`
          : rupees(d.value);
    out.push(`Concession ${what}: ${rupees(d.amount)} (${d.reason})`);
  }
  if (account.totals.advance > 0) {
    out.push(`Advance with the school: ${rupees(account.totals.advance)}`);
  }
  if (account.totals.pending > 0) {
    const waiting = waitingIn(account.payments);
    out.push(
      `${waiting[0].toUpperCase()}${waiting.slice(1)} not cleared yet: ${rupees(
        account.totals.pending,
      )}`,
    );
  }
  const bus = account.bus;
  if (bus) {
    out.push(
      bus.way === 'year'
        ? `Bus fee for the year: ${rupees(bus.amount)}`
        : `Bus fee: ${rupees(bus.amount)} a month, ${bus.months.length} ${
            bus.months.length === 1 ? 'month' : 'months'
          }`,
    );
  }
  for (const s of account.siblings ?? []) {
    out.push(
      `Sibling in this school: ${s.name}${
        s.classLabel ? ` (${s.classLabel})` : ''
      }`,
    );
  }
  const w = account.staffWard;
  if (w) {
    out.push(
      `${w.relation === 'child' ? 'Child' : 'Relative'} of ${w.name} (${
        w.kind
      })`,
    );
  }
  return out;
}

/** The fee row's line for one receipt: what kind of paper it is and where it stands. */
export const receiptLine = (p: FeePayment) =>
  `${p.number} · ${rupees(p.amount)}${
    p.status === 'pending' ? ' · Not cleared' : ''
  }`;

/**
 * The next fee to pay after today (2026-12-07, owner: the student's page says when the next fee is due): the earliest day a fee still owed
 * falls on, and all that falls due that day; null when nothing is owed later. In paise, so the sum is never a paisa out. Same as the website.
 */
export function nextFee(
  lines: readonly Pick<FeeLine, 'dueDate' | 'due' | 'status'>[],
): { dueDate: string; amount: number } | null {
  const later = lines.filter(l => l.due > 0 && l.status === 'upcoming');
  if (later.length === 0) {
    return null;
  }
  const dueDate = later.reduce(
    (first, l) => (l.dueDate < first ? l.dueDate : first),
    later[0].dueDate,
  );
  return {
    dueDate,
    amount: toR(
      later
        .filter(l => l.dueDate === dueDate)
        .reduce((sum, l) => sum + toP(l.due), 0),
    ),
  };
}

/** The parent's mobile the receipts go to on WhatsApp. */
export const parentMobile = (account: FeeAccount) =>
  account.student.guardians.find(g => g.mobile)?.mobile ?? null;
