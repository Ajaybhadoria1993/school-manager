import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { personOf } from "../../users/services/personOf";
import { PAY_DAYS_BEFORE_SESSION } from "../constants";
import { FeeAccount, type IFeeAccount, type IFeePayment, type Person } from "../models/FeeAccount";
import { FeeCounter } from "../models/FeeCounter";
import type { PaymentInput, RefundInput, SettleInput } from "../schemas/fees.schemas";
import { allocate, allocateOnce, rupees, settleLines, sumOf, type Allocation } from "./accountCalc";
import { dayOf, lineOf, moneyFor, newId, storedLine, toDate } from "./accountSync";
import { figureOf, offerOf, refundedOf, structureOf } from "./accountView";
import { accountOf, answer, changeAccount, problem, studentOf, type Held } from "./studentFees.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const RECEIPT_NOT_FOUND = () => ApiError.notFound("That receipt is not on this student", "FEE_RECEIPT_NOT_FOUND");
const REFUND_NOT_FOUND = () => ApiError.notFound("That return is not on this student", "FEE_REFUND_NOT_FOUND");
const DAY_MS = 86_400_000;

const plain = (held: Held) => held.doc.toObject<IFeeAccount>();

/** The day money moved: not in the future, and not long before the session. */
export function checkDay(day: string, year: Held["year"]) {
  if (day > todayInIndia()) throw problem("paidOn", "The date cannot be in the future");
  const earliest = dayOf(new Date(year.startDate.getTime() - PAY_DAYS_BEFORE_SESSION * DAY_MS));
  if (day < earliest) throw problem("paidOn", `Choose a day nearer to ${year.name}`);
}

/** Where a payment goes, checked against what is still to pay: oldest first, or the whole yearly fee at once with its discount. */
async function allocationsFor(school: Types.ObjectId, held: Held, input: { amount: number; paidOn: string; once?: boolean }): Promise<Allocation[]> {
  const account = plain(held);
  const { lines, totals } = figureOf(account, held.student);
  if (!input.once) {
    if (input.amount > totals.due) throw problem("amount", `The amount is more than the ${rupees(totals.due)} still to pay`);
    return allocate(lines, input.amount);
  }
  const offer = offerOf(await structureOf(school, account), account, lines);
  if (!offer || input.paidOn > offer.lastDay) throw ApiError.conflict("The discount for paying at once is not available now", "NO_FULL_PAY_DISCOUNT");
  if (input.amount < offer.pay) throw problem("amount", `To get the discount pay at least ${rupees(offer.pay)}`);
  const most = sumOf([{ amount: totals.due }, { amount: -offer.off }]);
  if (input.amount > most) throw problem("amount", `The amount is more than the ${rupees(most)} still to pay`);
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
}

export class FeePaymentsService {
  /** Records money received and gives its receipt. `source` says whether it was typed or came from an uploaded file. */
  static async record(school: Types.ObjectId, by: Person, studentId: string, input: NewPayment, source: IFeePayment["source"] = "entry") {
    const id = new Types.ObjectId();
    let receipt: { seq: number; number: string } | null = null;
    const held = await changeAccount(
      () => accountOf(school, studentId, input.yearId),
      async (now) => {
        checkDay(input.paidOn, now.year);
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
          allocations: allocations.map((a) => ({ ...a, lineId: asId(a.lineId) })),
          source,
          receivedBy: by,
          createdAt: new Date(),
          cancelled: null,
        });
      }
    );
    return { held, receiptId: id.toString() };
  }

  static async take(tenantId: string, userId: string, studentId: string, input: PaymentInput) {
    const school = asId(tenantId);
    const { held, receiptId } = await FeePaymentsService.record(school, await personOf(userId), studentId, input);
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
        const account = plain(now);
        const left = sumOf([{ amount: figureOf(account, now.student).totals.paid }, { amount: -payment.amount }]);
        const returned = refundedOf(account);
        if (returned > left) throw ApiError.conflict(`${rupees(returned)} has been given back from the money paid. Cancel that return first.`, "REFUNDS_NEED_THIS_MONEY");
        payment.cancelled = { at: new Date(), by, reason };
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
        const paid = figureOf(account, now.student).totals.paid;
        if (input.total < paid) throw problem("total", `The total cannot be less than the ${rupees(paid)} already paid`);
        const lines = settleLines(account.lines.map(lineOf), moneyFor(account.payments), input.total, todayInIndia(), newId);
        now.doc.set("lines", lines.map(storedLine));
        now.doc.custom = true;
        now.doc.set("discount", null);
        now.doc.set("settlement", { total: input.total, note: input.note, by, at: new Date() });
      }
    );
    return answer(school, held);
  }

  /** Money given back to the family (caution money, an advance). */
  static async refund(tenantId: string, userId: string, studentId: string, input: RefundInput) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const held = await changeAccount(
      () => accountOf(school, studentId, input.yearId),
      (now) => {
        checkDay(input.paidOn, now.year);
        const account = plain(now);
        const free = sumOf([{ amount: figureOf(account, now.student).totals.paid }, { amount: -refundedOf(account) }]);
        if (input.amount > free) throw problem("amount", `Only ${rupees(free)} of the paid money can be given back`);
        now.doc.refunds.push({
          _id: new Types.ObjectId(),
          paidOn: toDate(input.paidOn),
          mode: input.mode,
          reference: input.reference,
          amount: input.amount,
          note: input.note,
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
        refund.cancelled = { at: new Date(), by, reason };
      }
    );
    return answer(school, held);
  }
}
