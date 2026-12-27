import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { personOf } from "../../users/services/personOf";
import { CLEARED_LATER, PAY_DAYS_BEFORE_SESSION, waitingWords, type PaymentMode } from "../constants";
import { FeeAccount, type IFeeAccount, type IFeePayment, type Person } from "../models/FeeAccount";
import { FeeCounter } from "../models/FeeCounter";
import { FeeStructure } from "../models/FeeStructure";
import type { PaymentInput, RefundInput, SettleInput } from "../schemas/fees.schemas";
import { allocate, allocateOnce, fineName, rupees, settleLines, sumOf, type Allocation } from "./accountCalc";
import { dayOf, lineOf, moneyOfAccount, newId, storedLine, toDate } from "./accountSync";
import { figureOf, offerOf, refundedOf, structureOf } from "./accountView";
import { purseOfAccount, receiptsOf, settleAdvance } from "./advance";
import { sendReceiptOnWhatsApp } from "./feeInvoices.service";
import { accountOf, answer, changeAccount, problem, studentOf, type Held } from "./studentFees.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const RECEIPT_NOT_FOUND = () => ApiError.notFound("That receipt is not on this student", "FEE_RECEIPT_NOT_FOUND");
const REFUND_NOT_FOUND = () => ApiError.notFound("That return is not on this student", "FEE_REFUND_NOT_FOUND");
const DAY_MS = 86_400_000;
export const bounceCharge = (mode: string) => (mode === "dd" ? "Demand draft bounce charge" : "Cheque bounce charge");

const plain = (held: Held) => held.doc.toObject<IFeeAccount>();

export const PAST_DAY = "Only the school admin or the principal can choose an earlier day";

/**
 * The day money moved: not in the future, and not long before the session. An earlier day than today only from the school admin or the
 * principal (`anyDay`, 2026-12-07 owner: an accountant enters what came in today, so the book of a day already closed cannot change).
 */
export function checkDay(day: string, year: Held["year"], anyDay: boolean) {
  const today = todayInIndia();
  if (day > today) throw problem("paidOn", "The date cannot be in the future");
  if (day < today && !anyDay) throw problem("paidOn", PAST_DAY);
  const earliest = dayOf(new Date(year.startDate.getTime() - PAY_DAYS_BEFORE_SESSION * DAY_MS));
  if (day < earliest) throw problem("paidOn", `Choose a day nearer to ${year.name}`);
}

/**
 * Where a payment goes, checked against what is still to pay: oldest first, or the whole yearly fee at once with its discount. More than is
 * owed only when the school says to keep the rest as advance (`advance`); cheques not cleared yet are part of what is owed already.
 */
async function allocationsFor(school: Types.ObjectId, held: Held, input: { amount: number; paidOn: string; once?: boolean; advance?: boolean }): Promise<Allocation[]> {
  const account = plain(held);
  const { lines, totals } = figureOf(account, held.student);
  const waiting = purseOfAccount(account).pending;
  const over = (most: number) => {
    if (input.amount <= most || input.advance) return;
    throw problem("amount", `The amount is more than the ${rupees(Math.max(0, most))} still to pay${waiting > 0 ? ` (${rupees(waiting)} is by a ${waitingWords(account.payments.filter((p) => !p.cancelled && p.clearance?.status === "pending").map((p) => p.mode))} not cleared yet)` : ""}`);
  };
  const room = sumOf([{ amount: totals.due }, { amount: -waiting }]);
  if (!input.once) {
    over(room);
    return allocate(lines, input.amount);
  }
  const offer = offerOf(await structureOf(school, account), account, lines);
  if (!offer || input.paidOn > offer.lastDay) throw ApiError.conflict("The discount for paying at once is not available now", "NO_FULL_PAY_DISCOUNT");
  if (input.amount < offer.pay) throw problem("amount", `To get the discount pay at least ${rupees(offer.pay)}`);
  over(sumOf([{ amount: room }, { amount: -offer.off }]));
  return allocateOnce(lines, offer, input.amount);
}

/** The next receipt number of a session: "2026-2027/0001". */
async function nextNumber(school: Types.ObjectId, year: Held["year"]): Promise<{ seq: number; number: string }> {
  const take = () =>
    FeeCounter.findOneAndUpdate({ tenantId: school, academicYearId: year._id }, { $inc: { seq: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  // Two first receipts at the same moment both try to make the counter: the second finds it on its next try.
  const counter = await take().catch((err: { code?: number }) => {
    if (err.code !== 11000) throw err;
    return take();
  });
  const seq = counter!.seq;
  return { seq, number: `${year.name}/${String(seq).padStart(4, "0")}` };
}

export interface NewPayment {
  amount: number;
  paidOn: string;
  mode: IFeePayment["mode"];
  reference: string | null;
  note: string | null;
  once?: boolean;
  yearId?: string;
  key?: string;
  /** The school said to keep what is over what is owed as advance. */
  advance?: boolean;
  /** A late fee the cashier adds to one fee (its line id) with this payment. */
  lateFee?: { lineId: string; amount: number };
}

/**
 * The late fee the cashier asked for (2026-12-22, owner): its own fee line "Late fine: <fee>", kept by hand so the school's late-fine rule never
 * changes or drops it. It sorts right after its fee, so this payment pays the fee and then the fine. More than once on a fee adds up.
 */
function addLateFee(held: Held, fee: NonNullable<NewPayment["lateFee"]>, paidOn: string, by: Person) {
  const on = figureOf(plain(held), held.student).lines.find((l) => l.id === fee.lineId);
  if (!on) throw problem("lateFee", "Choose the fee the late fee is for");
  if (on.kind === "fine") throw problem("lateFee", "A late fee cannot be added to a late fee");
  if (on.due <= 0) throw problem("lateFee", "This fee is paid already, no late fee can be added");
  if (on.dueDate >= paidOn) throw problem("lateFee", "This fee is not late on that day");
  if (held.doc.waivedFines.some((w) => w.lineId.toString() === on.id)) throw problem("lateFee", "The late fine of this fee was let go");
  const fines = held.doc.lines.filter((l) => l.kind === "fine" && l.itemId?.toString() === on.id);
  if (fines.some((l) => !l.manual)) throw problem("lateFee", "A late fine is already on this fee");
  const mine = fines[0];
  if (mine) {
    mine.amount = sumOf([{ amount: mine.amount }, { amount: fee.amount }]);
    if (!(mine.addedBy ?? "").split(", ").includes(by.name)) mine.addedBy = [mine.addedBy, by.name].filter(Boolean).join(", ");
    return;
  }
  const dueDate = dayOf(new Date(Date.parse(`${on.dueDate}T00:00:00Z`) + DAY_MS));
  held.doc.lines.push(storedLine({ id: newId(), kind: "fine", itemId: on.id, name: fineName(on.name), dueDate, amount: fee.amount, optional: false, since: todayInIndia(), manual: true, addedBy: by.name }));
}

/**
 * The caution money (a refundable fee of the class) that was paid and has not gone back: what receipts put on those fees, less what returns took
 * from the money paid (the part not from the advance). A fee the class no longer lists is not caution money.
 */
async function cautionLeft(school: Types.ObjectId, account: IFeeAccount): Promise<number> {
  const itemIds = account.lines.filter((l) => l.kind === "admission" && l.itemId).map((l) => l.itemId!);
  if (itemIds.length === 0) return 0;
  const classes = await FeeStructure.find({ tenantId: school, "items._id": { $in: itemIds } }).select("items").lean();
  const refundable = new Set(classes.flatMap((c) => c.items.filter((i) => i.refundable).map((i) => i._id.toString())));
  const lineIds = new Set(account.lines.filter((l) => l.itemId && refundable.has(l.itemId.toString())).map((l) => l._id.toString()));
  const paid = sumOf(account.payments.filter((p) => !p.cancelled).flatMap((p) => p.allocations).filter((a) => lineIds.has(a.lineId.toString())).map((a) => ({ amount: a.amount })));
  const taken = sumOf(account.refunds.filter((r) => !r.cancelled).map((r) => ({ amount: r.amount - (r.fromAdvance ?? 0) })));
  return Math.max(0, sumOf([{ amount: paid }, { amount: -taken }]));
}

export class FeePaymentsService {
  /** Records money received and gives its receipt. `source` says whether it was typed or came from an uploaded file. */
  static async record(school: Types.ObjectId, by: Person, studentId: string, input: NewPayment, anyDay: boolean, source: IFeePayment["source"] = "entry") {
    let id = new Types.ObjectId();
    /** False when this was a payment saved already (the same key sent again). */
    let added = false;
    let receipt: { seq: number; number: string } | null = null;
    const held = await changeAccount(
      () => accountOf(school, studentId, input.yearId),
      async (now) => {
        // Already saved (sent again after a network failure, or twice at once: the second is made again on the fresh record and finds it).
        const saved = input.key ? now.doc.payments.find((p) => p.key === input.key) : undefined;
        added = !saved;
        if (saved) {
          if (saved.amount !== input.amount || saved.cancelled) throw ApiError.conflict(`This payment is already saved as receipt ${saved.number}`, "FEE_PAYMENT_ALREADY_SAVED");
          id = saved._id;
          return;
        }
        checkDay(input.paidOn, now.year, anyDay);
        // The same cheque (or draft) typed twice is a slip: one that was cancelled or came back may be typed again (QA 2026-12-12).
        const number = input.reference?.trim().toLowerCase();
        const entered = number && CLEARED_LATER.includes(input.mode as PaymentMode) ? now.doc.payments.find((p) => !p.cancelled && p.mode === input.mode && p.reference?.trim().toLowerCase() === number) : undefined;
        if (entered) throw ApiError.conflict(`${input.mode === "dd" ? "Demand draft" : "Cheque"} ${entered.reference} is already entered for this student`, "FEE_CHEQUE_ALREADY_ENTERED");
        // A cheque or a demand draft typed in waits to be cleared: checked now, put on the fees when it is cleared.
        const waits = source === "entry" && CLEARED_LATER.includes(input.mode as PaymentMode);
        if (input.lateFee) addLateFee(now, input.lateFee, input.paidOn, by);
        const allocations = await allocationsFor(school, now, input);
        receipt ??= await nextNumber(school, now.year);
        now.doc.payments.push({
          _id: id,
          ...receipt,
          paidOn: toDate(input.paidOn),
          mode: input.mode,
          reference: input.reference,
          amount: input.amount,
          note: input.note,
          allocations: waits ? [] : allocations.map((a) => ({ ...a, lineId: asId(a.lineId) })),
          clearance: waits ? { status: "pending", on: null, by: null } : null,
          once: waits && !!input.once,
          source,
          key: input.key ?? null,
          receivedBy: by,
          createdAt: new Date(),
          cancelled: null,
        });
      }
    );
    return { held, receiptId: id.toString(), added };
  }

  static async take(tenantId: string, userId: string, studentId: string, input: PaymentInput, anyDay: boolean) {
    const school = asId(tenantId);
    const { held, receiptId, added } = await FeePaymentsService.record(school, await personOf(userId), studentId, input, anyDay);
    // The parent gets the receipt on WhatsApp. A cheque or a draft waits until it is cleared (`clear`).
    const taken = held.doc.payments.find((p) => p._id.toString() === receiptId);
    if (added && !taken?.clearance) sendReceiptOnWhatsApp(school, studentId, receiptId);
    return { receiptId, account: await answer(school, held) };
  }

  /** The year whose account holds a receipt or a return. */
  private static async yearWith(school: Types.ObjectId, studentId: string, field: "payments" | "refunds", id: string, missing: () => ApiError): Promise<string> {
    await studentOf(school, studentId);
    const found = await FeeAccount.findOne({ tenantId: school, studentId, [`${field}._id`]: id }).select("academicYearId").lean();
    if (!found) throw missing();
    return found.academicYearId.toString();
  }

  /** A wrong receipt is cancelled with its reason: it stays on the record, and its money is due again. */
  static async cancel(tenantId: string, userId: string, studentId: string, paymentId: string, reason: string) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const yearId = await FeePaymentsService.yearWith(school, studentId, "payments", paymentId, RECEIPT_NOT_FOUND);
    const held = await changeAccount(
      () => accountOf(school, studentId, yearId),
      (now) => {
        const payment = now.doc.payments.find((p) => p._id.toString() === paymentId)!;
        if (payment.cancelled) throw ApiError.conflict("This receipt is already cancelled", "FEE_RECEIPT_CANCELLED");
        if (payment.source === "carried") throw ApiError.conflict("This is an earlier year's advance: it cannot be cancelled", "FEE_RECEIPT_CARRIED");
        // Without this receipt, the money given back must still have come from somewhere: from the money received, and from the advance.
        const account = plain(now);
        const without = account.payments.map((p) => (p._id.toString() === paymentId ? { ...p, cancelled: { at: new Date(), by, reason } } : p));
        const after = purseOfAccount({ payments: without, refunds: account.refunds });
        if (after.refunded > after.received || after.advance < 0)
          throw ApiError.conflict(`${rupees(after.refunded)} has been given back from the money paid. Cancel that return first.`, "REFUNDS_NEED_THIS_MONEY");
        payment.cancelled = { at: new Date(), by, reason };
      }
    );
    return answer(school, held);
  }

  /** A cheque or a demand draft waiting to be cleared (one that is cleared or bounced is not). */
  private static waiting(now: Held, paymentId: string) {
    const payment = now.doc.payments.find((p) => p._id.toString() === paymentId)!;
    if (payment.cancelled || payment.clearance?.status !== "pending") throw ApiError.conflict("This receipt is not waiting to be cleared", "FEE_NOT_WAITING");
    return payment;
  }

  /**
   * The bank has paid the cheque or draft (2026-12-07, owner): its money goes on the fees of today, oldest first (the whole yearly fee at once with its
   * discount when it was given for that and the discount still stands); what is over is the student's advance.
   */
  static async clear(tenantId: string, userId: string, studentId: string, paymentId: string) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const yearId = await FeePaymentsService.yearWith(school, studentId, "payments", paymentId, RECEIPT_NOT_FOUND);
    const held = await changeAccount(
      () => accountOf(school, studentId, yearId),
      async (now) => {
        const payment = FeePaymentsService.waiting(now, paymentId);
        payment.clearance = { status: "cleared", on: toDate(todayInIndia()), by };
        const input = { amount: payment.amount, paidOn: dayOf(payment.paidOn), advance: true };
        const once = payment.once ? await allocationsFor(school, now, { ...input, once: true }).catch(() => null) : null;
        const allocations = once ?? (await allocationsFor(school, now, input));
        payment.allocations.push(...allocations.map((a) => ({ ...a, lineId: asId(a.lineId) })));
      }
    );
    sendReceiptOnWhatsApp(school, studentId, paymentId);
    return answer(school, held);
  }

  /** The cheque or draft came back unpaid: the receipt is cancelled with the reason; the school may ask a charge for it (a fee due today). */
  static async bounce(tenantId: string, userId: string, studentId: string, paymentId: string, input: { reason: string; charge: number | null }) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const yearId = await FeePaymentsService.yearWith(school, studentId, "payments", paymentId, RECEIPT_NOT_FOUND);
    const held = await changeAccount(
      () => accountOf(school, studentId, yearId),
      (now) => {
        const payment = FeePaymentsService.waiting(now, paymentId);
        const today = todayInIndia();
        payment.clearance = { status: "bounced", on: toDate(today), by };
        payment.cancelled = { at: new Date(), by, reason: input.reason };
        if (input.charge) now.doc.lines.push(storedLine({ id: newId(), kind: "own", itemId: null, name: bounceCharge(payment.mode), dueDate: today, amount: input.charge, optional: false, since: today }));
      }
    );
    return answer(school, held);
  }

  /** The final fee a school decides for a student (one who is leaving): what is paid stays, the rest is one fee due now. */
  static async settle(tenantId: string, userId: string, studentId: string, input: SettleInput) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const held = await changeAccount(
      () => accountOf(school, studentId, input.yearId),
      (now) => {
        const account = plain(now);
        const { lines: views, totals } = figureOf(account, now.student);
        // What was moved into a later session is asked there: it stays settled here, like money paid. An earlier session's due moved in is
        // not in this figure (it stays as it is, `settleLines`), nor is what was paid on it.
        const previousPaid = sumOf(views.filter((l) => l.kind === "previous").map((l) => ({ amount: l.paid })));
        const { moved } = totals;
        const paid = sumOf([{ amount: totals.paid }, { amount: -previousPaid }]);
        const floor = sumOf([{ amount: paid }, { amount: moved }]);
        if (input.total < floor) throw problem("total", moved > 0 ? `The total cannot be less than the ${rupees(floor)} already paid or moved to the next year` : `The total cannot be less than the ${rupees(paid)} already paid`);
        const lines = settleLines(account.lines.map(lineOf), moneyOfAccount(account), input.total, todayInIndia(), newId);
        now.doc.set("lines", lines.map(storedLine));
        now.doc.custom = true;
        now.doc.set("discount", null);
        now.doc.set("settlement", { total: input.total, note: input.note, by, at: new Date() });
      }
    );
    return answer(school, held);
  }

  /** Money given back to the family (caution money, an advance). */
  static async refund(tenantId: string, userId: string, studentId: string, input: RefundInput, anyDay: boolean) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const held = await changeAccount(
      () => accountOf(school, studentId, input.yearId),
      async (now) => {
        checkDay(input.paidOn, now.year, anyDay);
        settleAdvance(now.doc, now.student);
        const purse = purseOfAccount(plain(now));
        // Only caution money and an advance go back by a return (QA 2026-12-12, owner): the caution money paid that has not gone back yet, and the advance.
        const free = sumOf([{ amount: purse.advance }, { amount: await cautionLeft(school, plain(now)) }]);
        if (input.amount > free) throw problem("amount", `Only ${rupees(free)} can be given back: the caution money paid and any advance`);
        now.doc.refunds.push({
          _id: new Types.ObjectId(),
          paidOn: toDate(input.paidOn),
          mode: input.mode,
          reference: input.reference,
          amount: input.amount,
          note: input.note,
          // Money given back is taken from the advance first.
          fromAdvance: Math.min(input.amount, purse.advance),
          movedTo: null,
          by,
          createdAt: new Date(),
          cancelled: null,
        });
      }
    );
    return answer(school, held);
  }

  static async cancelRefund(tenantId: string, userId: string, studentId: string, refundId: string, reason: string) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const yearId = await FeePaymentsService.yearWith(school, studentId, "refunds", refundId, REFUND_NOT_FOUND);
    const held = await changeAccount(
      () => accountOf(school, studentId, yearId),
      (now) => {
        const refund = now.doc.refunds.find((r) => r._id.toString() === refundId)!;
        if (refund.cancelled) throw ApiError.conflict("This return is already cancelled", "FEE_REFUND_CANCELLED");
        if (refund.movedTo) throw ApiError.conflict("This advance was moved into a later year: it cannot be cancelled", "FEE_ADVANCE_MOVED");
        refund.cancelled = { at: new Date(), by, reason };
      }
    );
    return answer(school, held);
  }
}
