import { MODE_LABELS, type StoredMode } from "../constants";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { letterhead, note, pairs, pdfBuffer, pdfDay, rs, rupeesInWords, signature, stamp, table } from "../../../utils/pdf/pdfKit";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Audience } from "../../notifications/services/audience";
import { NotificationService } from "../../notifications/services/notification.service";
import { WhatsAppMessages } from "../../whatsapp/services/whatsappMessages";
import { FeeAccount, type IFeeAccount } from "../models/FeeAccount";
import { accountDto, type AccountDto } from "./accountView";
import type { FeeYear } from "./accountSync";
import { accountOf, studentOf } from "./studentFees.service";

/** A paper made for download or sharing: the file's name and its bytes. */
export interface PdfFile {
  filename: string;
  pdf: Buffer;
}

const modeText = (mode: string) => MODE_LABELS[mode as StoredMode] ?? mode;
const safe = (text: string) => text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

const schoolOf = (dto: AccountDto) => ({ name: dto.school.name, address: [dto.school.address, dto.school.phone ? `Phone ${dto.school.phone}` : ""].filter(Boolean).join("  |  ") });

/** The account that holds a receipt, as the school sees it. */
async function dtoOfReceipt(school: Types.ObjectId, paymentId: string) {
  const found = await FeeAccount.findOne({ tenantId: school, "payments._id": paymentId }).lean<IFeeAccount>();
  if (!found) throw ApiError.notFound("That receipt is not here", "FEE_RECEIPT_NOT_FOUND");
  const [student, year] = await Promise.all([studentOf(school, found.studentId.toString()), AcademicYear.findOne({ tenantId: school, _id: found.academicYearId }).select("name status startDate endDate").lean<FeeYear>()]);
  return accountDto(school, found, student, year!);
}

/** One receipt: who paid for which fees, how, the total in words, and a CANCELLED stamp on a cancelled one. */
export async function feeReceiptPdf(school: Types.ObjectId, paymentId: string): Promise<PdfFile> {
  const dto = await dtoOfReceipt(school, paymentId);
  const payment = dto.payments.find((p) => p.id === paymentId)!;
  const parent = dto.student.guardians[0];
  const pdf = await pdfBuffer(`Fee receipt ${payment.number}`, (doc) => {
    letterhead(doc, schoolOf(dto), "Fee receipt", `Receipt no. ${payment.number}`);
    if (payment.status === "cancelled") stamp(doc, "CANCELLED");
    if (payment.status === "bounced") stamp(doc, "BOUNCED");
    if (payment.status === "pending") stamp(doc, "NOT CLEARED YET");
    pairs(doc, [
      ["Student", dto.student.name],
      ["Admission no.", dto.student.admissionNumber],
      ["Class", dto.student.classLabel ?? ""],
      ["Parent", parent ? `${parent.name} (${parent.relation})` : ""],
      ["Date", pdfDay(payment.paidOn)],
      ["Session", dto.year.name],
      ["Paid by", modeText(payment.mode) + (payment.reference ? `  ${payment.reference}` : "")],
      ["Received by", payment.receivedBy],
    ]);
    doc.moveDown(0.4);
    table(
      doc,
      [
        { label: "Fee", weight: 6 },
        { label: "Discount", weight: 2, align: "right" },
        { label: "Amount paid", weight: 2.5, align: "right" },
      ],
      [
        ...payment.lines.map((l) => [l.fromAdvance ? `${l.name} (from advance)` : l.name, l.off ? rs(l.off) : "", rs(l.amount)]),
        // A cheque puts its money on the fees when it is cleared; what is on no fee is kept as advance.
        ...(payment.status === "pending" ? [["Goes on the fees when the cheque is cleared", "", rs(payment.amount)]] : []),
        ...(payment.advance > 0 ? [["Kept as advance", "", rs(payment.advance)]] : []),
      ],
      ["Total received", "", rs(payment.amount)]
    );
    note(doc, rupeesInWords(payment.amount));
    if (payment.note) note(doc, `Note: ${payment.note}`, true);
    if (payment.cancelled) note(doc, `Cancelled on ${pdfDay(payment.cancelled.at)} by ${payment.cancelled.by}: ${payment.cancelled.reason}`, true);
    note(doc, `Still to pay for ${dto.year.name}: ${rs(dto.totals.due)}`, true);
    if (dto.totals.advance > 0) note(doc, `Advance with the school: ${rs(dto.totals.advance)}`, true);
    signature(doc, "Parent's signature", "Accountant / authorised signatory");
  });
  return { filename: `Receipt-${safe(payment.number)}-${safe(dto.student.name)}.pdf`, pdf };
}

/** Money given back to a family (caution money, an advance): its own numbered voucher, with a line for the receiver to sign. */
export async function refundVoucherPdf(school: Types.ObjectId, refundId: string): Promise<PdfFile> {
  const found = await FeeAccount.findOne({ tenantId: school, "refunds._id": refundId }).lean<IFeeAccount>();
  const missing = () => ApiError.notFound("That return is not here", "FEE_REFUND_NOT_FOUND");
  if (!found) throw missing();
  const [student, year] = await Promise.all([studentOf(school, found.studentId.toString()), AcademicYear.findOne({ tenantId: school, _id: found.academicYearId }).select("name status startDate endDate").lean<FeeYear>()]);
  const dto = await accountDto(school, found, student, year!);
  const back = dto.refunds.find((r) => r.id === refundId);
  // An advance moved into a later year left nobody's hands: there is nothing to sign for.
  if (!back || back.moved) throw missing();
  const parent = dto.student.guardians[0];
  const pdf = await pdfBuffer(`Money given back ${back.number}`, (doc) => {
    letterhead(doc, schoolOf(dto), "Money given back", `Voucher no. ${back.number}`);
    if (back.status === "cancelled") stamp(doc, "CANCELLED");
    pairs(doc, [
      ["Student", dto.student.name],
      ["Admission no.", dto.student.admissionNumber],
      ["Class", dto.student.classLabel ?? ""],
      ["Parent", parent ? `${parent.name} (${parent.relation})` : ""],
      ["Date", pdfDay(back.paidOn)],
      ["Session", dto.year.name],
      ["Given by", modeText(back.mode) + (back.reference ? `  ${back.reference}` : "")],
      ["Handed over by", back.by],
    ]);
    doc.moveDown(0.6);
    note(doc, `Amount: ${rs(back.amount)}`);
    note(doc, rupeesInWords(back.amount));
    note(doc, `For: ${back.note}`, true);
    if (back.cancelled) note(doc, `Cancelled on ${pdfDay(back.cancelled.at)} by ${back.cancelled.by}: ${back.cancelled.reason}`, true);
    signature(doc, "Receiver's signature", "Accountant / authorised signatory");
  });
  return { filename: `Refund-${safe(back.number)}-${safe(dto.student.name)}.pdf`, pdf };
}

/** A student's fee bill for a session: every fee with its date, the discount, what is paid and what is due now. */
export async function feeBillPdf(school: Types.ObjectId, studentId: string, yearId?: string): Promise<PdfFile> {
  const held = await accountOf(school, studentId, yearId, true);
  const dto = await accountDto(school, held.doc.toObject<IFeeAccount>(), held.student, held.year);
  const parent = dto.student.guardians[0];
  const pdf = await pdfBuffer(`Fee bill ${dto.student.name}`, (doc) => {
    letterhead(doc, schoolOf(dto), "Fee bill", dto.year.name);
    pairs(doc, [
      ["Student", dto.student.name],
      ["Admission no.", dto.student.admissionNumber],
      ["Class", dto.student.classLabel ?? ""],
      ["Parent", parent ? `${parent.name} (${parent.relation})` : ""],
    ]);
    doc.moveDown(0.4);
    table(
      doc,
      [
        { label: "Fee", weight: 4 },
        { label: "Due date", weight: 2 },
        { label: "Amount", weight: 2, align: "right" },
        { label: "Discount", weight: 2, align: "right" },
        { label: "Paid", weight: 2, align: "right" },
        { label: "Due", weight: 2, align: "right" },
      ],
      dto.lines.map((l) => [l.name, pdfDay(l.dueDate), rs(l.amount), l.discount + l.off ? rs(l.discount + l.off) : "", rs(l.paid), rs(l.due)]),
      ["Total", "", rs(dto.lines.reduce((sum, l) => sum + Math.round(l.amount * 100), 0) / 100), dto.totals.discount ? rs(dto.totals.discount) : "", rs(dto.totals.paid), rs(dto.totals.due)]
    );
    const valid = dto.payments.filter((p) => p.status === "valid");
    if (valid.length) {
      note(doc, "Payments received");
      table(
        doc,
        [
          { label: "Receipt", weight: 3 },
          { label: "Date", weight: 2 },
          { label: "Mode", weight: 2 },
          { label: "Amount", weight: 2, align: "right" },
        ],
        valid.map((p) => [p.number, pdfDay(p.paidOn), modeText(p.mode), rs(p.amount)])
      );
    }
    const waiting = dto.payments.filter((p) => p.status === "pending");
    if (waiting.length) note(doc, `Cheques not cleared yet: ${waiting.map((p) => `${p.number} ${rs(p.amount)}`).join(", ")}`, true);
    if (dto.totals.advance > 0) note(doc, `Advance with the school: ${rs(dto.totals.advance)}`, true);
    note(doc, `To pay now: ${rs(dto.totals.dueNow)}`);
  });
  return { filename: `Fee-bill-${safe(dto.student.name)}-${safe(dto.year.name)}.pdf`, pdf };
}

/** Tells the parents of the student who paid, in their app: "Fee received for Asha: Rs. 5,000". Gives how many parents have a login to hear it. */
export async function tellParentsOfReceipt(school: Types.ObjectId, paymentId: string): Promise<number> {
  const dto = await dtoOfReceipt(school, paymentId);
  const payment = dto.payments.find((p) => p.id === paymentId)!;
  // A cheque not cleared yet is not money received: WhatsApp says "has received" only of a payment that counts.
  if (payment.status === "valid") WhatsAppMessages.feeReceipt(school.toString(), { studentId: dto.student.id, amount: payment.amount, number: payment.number, paidOn: payment.paidOn });
  const parents = (await Audience.parentsOf(school.toString(), [dto.student.id])).get(dto.student.id) ?? [];
  if (parents.length === 0) return 0;
  await NotificationService.send(school.toString(), null, [
    {
      to: parents,
      kind: "fees.receipt",
      title: `Fee received for ${dto.student.name}: ${rs(payment.amount)}`,
      body: `Receipt ${payment.number}, ${pdfDay(payment.paidOn)}. ${dto.totals.due > 0 ? `Still to pay: ${rs(dto.totals.due)}.` : "Nothing is due."}`,
      link: `/my-children/${dto.student.id}`,
      childId: dto.student.id,
    },
  ]);
  return parents.length;
}
