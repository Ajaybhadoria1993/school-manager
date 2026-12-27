import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { amountText, longDay, WhatsAppMessages, type FeeDueFacts } from "../../whatsapp/services/whatsappMessages";
import { waitingWords } from "../constants";
import { FeeAccount, type IFeeAccount } from "../models/FeeAccount";
import { sumOf, type LineView } from "./accountCalc";
import { runningYear, syncAccounts } from "./accountSync";
import { accountDto, FIGURE_FIELDS, figureOf } from "./accountView";
import { dtoOfReceipt, dtoOfRefund, feeBillPdf, feeReceiptPdf, feeTotalPdf, receiptReader, refundVoucherPdf } from "./feeInvoices.service";
import { accountOf, studentOf } from "./studentFees.service";

/**
 * What the school sends a parent on WhatsApp with a button (docs/whatsapp.md): the fee still to be paid, or one of the fee papers as a PDF. Each
 * goes at once through Meta, and gives the number it went to, or says why it did not go.
 */
export interface SentOnWhatsApp {
  mobile: string;
}

const money = (n: number) => `Rs ${amountText(n)}`;

/** What a reminder says of the fees asked for: their sum, the earliest due date, and their names, oldest first. */
export function dueFacts(studentId: string, asked: LineView[]): FeeDueFacts {
  const inOrder = [...asked].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return { studentId, amount: sumOf(inOrder.map((l) => ({ amount: l.due }))), dueDate: inOrder[0].dueDate, names: inOrder.map((l) => l.name) };
}

/** Asks the parent for every fee whose day has come, over every session (an earlier year's fee says its year), as the daily reminder does. */
export async function remindOnWhatsApp(tenantId: string, studentId: string): Promise<SentOnWhatsApp> {
  const school = new Types.ObjectId(tenantId);
  const student = await studentOf(school, studentId);
  const year = await runningYear(school);
  if (year) await syncAccounts(school, year, { studentIds: [student._id] });
  const accounts = await FeeAccount.find({ tenantId: school, studentId: student._id }).select(FIGURE_FIELDS).lean<IFeeAccount[]>();
  const years = await AcademicYear.find({ tenantId: school, _id: { $in: accounts.map((a) => a.academicYearId) } }).select("name").lean();
  const nameOf = new Map(years.map((y) => [y._id.toString(), y.name]));
  const owed = accounts.flatMap((account) => {
    const lines = figureOf(account, student).lines.filter((l) => l.due > 0 && l.status !== "upcoming");
    return year && account.academicYearId.equals(year._id) ? lines : lines.map((l) => ({ ...l, name: `${l.name} (${nameOf.get(account.academicYearId.toString()) ?? ""})` }));
  });
  if (owed.length === 0) throw ApiError.conflict("This student has no fee to pay now, so there is nothing to remind of.", "FEE_NOTHING_DUE");
  return WhatsAppMessages.feeDueNow(tenantId, dueFacts(studentId, owed));
}

/** A receipt: the usual receipt message; one paid by a cheque not cleared yet goes as a paper that says so, never as money received. */
export async function sendFeeReceipt(school: Types.ObjectId, paymentId: string): Promise<SentOnWhatsApp> {
  const dto = await dtoOfReceipt(school, paymentId);
  const payment = dto.payments.find((p) => p.id === paymentId)!;
  if (payment.status === "cancelled" || payment.status === "bounced") throw ApiError.conflict("This receipt is cancelled, so it is not sent to the parent.", "FEE_RECEIPT_CANCELLED");
  if (payment.status === "pending") {
    return WhatsAppMessages.paperNow(school.toString(), `fee-receipt|${paymentId}`, {
      studentId: dto.student.id,
      paper: `Fee receipt ${payment.number}`,
      details: `${money(payment.amount)} by ${waitingWords([payment.mode])}, not cleared yet`,
      file: () => feeReceiptPdf(school, paymentId),
    });
  }
  return WhatsAppMessages.feeReceiptNow(school.toString(), dto.student.id, paymentId, receiptReader(school, paymentId));
}

export async function sendRefundVoucher(school: Types.ObjectId, refundId: string): Promise<SentOnWhatsApp> {
  const { dto, back } = await dtoOfRefund(school, refundId);
  if (back.status === "cancelled") throw ApiError.conflict("This voucher is cancelled, so it is not sent to the parent.", "FEE_REFUND_CANCELLED");
  return WhatsAppMessages.paperNow(school.toString(), `refund-voucher|${refundId}`, {
    studentId: dto.student.id,
    paper: `Money given back, voucher ${back.number}`,
    details: `${money(back.amount)} on ${longDay(back.paidOn)}`,
    file: () => refundVoucherPdf(school, refundId),
  });
}

/** The student's account of a session, for the papers that are made of the whole of it. */
async function accountFor(school: Types.ObjectId, studentId: string, yearId?: string) {
  const held = await accountOf(school, studentId, yearId, true);
  return accountDto(school, held.doc.toObject<IFeeAccount>(), held.student, held.year);
}

export async function sendFeeBill(school: Types.ObjectId, studentId: string, yearId?: string): Promise<SentOnWhatsApp> {
  const { totals, year } = await accountFor(school, studentId, yearId);
  const details = totals.dueNow > 0 ? `${money(totals.dueNow)} to pay now` : totals.due > 0 ? `Nothing to pay now, ${money(totals.due)} later` : "Nothing is due";
  return WhatsAppMessages.paperNow(school.toString(), `fee-bill|${studentId}|${year.id}`, { studentId, paper: `Fee bill ${year.name}`, details, file: () => feeBillPdf(school, studentId, year.id) });
}

export async function sendFeeTotal(school: Types.ObjectId, studentId: string, yearId?: string): Promise<SentOnWhatsApp> {
  const { totals, year } = await accountFor(school, studentId, yearId);
  const details = `${money(totals.paid)} paid, ${totals.due > 0 ? `${money(totals.due)} still to pay` : "nothing is due"}`;
  return WhatsAppMessages.paperNow(school.toString(), `fee-total|${studentId}|${year.id}`, { studentId, paper: `Total receipt ${year.name}`, details, file: () => feeTotalPdf(school, studentId, year.id) });
}
