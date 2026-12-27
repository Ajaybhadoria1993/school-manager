import { MODE_LABELS, startCapital, waitingWords, type StoredMode } from "../constants";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { letterhead, note, pairs, pdfBuffer, pdfDay, poweredBy, rs, rupeesInWords, signature, stamp, table } from "../../../utils/pdf/pdfKit";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Audience } from "../../notifications/services/audience";
import { NotificationService } from "../../notifications/services/notification.service";
import { WhatsAppMessages, type ReceiptMessage } from "../../whatsapp/services/whatsappMessages";
import { FeeAccount, type IFeeAccount } from "../models/FeeAccount";
import { SchoolLogo } from "../../tenants/models/SchoolLogo";
import { Tenant } from "../../tenants/models/Tenant";
import { sumOf } from "./accountCalc";
import { accountDto, type AccountDto } from "./accountView";
import type { FeeYear } from "./accountSync";
import { accountOf, studentOf } from "./studentFees.service";
import { fileBytes } from "../../storage/storedFiles";

/** A paper made for download or sharing: the file's name and its bytes. */
export interface PdfFile {
  filename: string;
  pdf: Buffer;
}

const modeText = (mode: string) => MODE_LABELS[mode as StoredMode] ?? mode;
const safe = (text: string) => text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** "Receipt-RC-1-Asha-Rao.pdf". A name with no English letter would leave nothing: the admission number stands for the student then. */
const fileName = (kind: string, number: string, student: { name: string; admissionNumber: string }, last = "") =>
  `${[kind, safe(number), safe(student.name) || safe(student.admissionNumber), safe(last)].filter(Boolean).join("-")}.pdf`;

const schoolOf = (dto: AccountDto, logo?: Buffer) => ({ name: dto.school.name, address: [dto.school.address, dto.school.phone ? `Phone ${dto.school.phone}` : ""].filter(Boolean).join("  |  "), logo });

/** The school's logo for a paper (another medium shows the school's one logo). A WebP cannot be drawn on a PDF, so it is left out. */
async function logoOf(school: Types.ObjectId): Promise<Buffer | undefined> {
  const tenant = await Tenant.findById(school).select("parentTenantId").lean();
  const logo = await SchoolLogo.findOne({ tenantId: tenant?.parentTenantId ?? school }).select("data storageKey contentType").lean();
  return logo && /^image\/(png|jpeg)$/.test(logo.contentType) ? fileBytes(logo.storageKey, logo.data) : undefined;
}

/** The account that holds a receipt, as the school sees it. */
export async function dtoOfReceipt(school: Types.ObjectId, paymentId: string) {
  const found = await FeeAccount.findOne({ tenantId: school, "payments._id": paymentId }).lean<IFeeAccount>();
  if (!found) throw ApiError.notFound("That receipt is not here", "FEE_RECEIPT_NOT_FOUND");
  const [student, year] = await Promise.all([studentOf(school, found.studentId.toString()), AcademicYear.findOne({ tenantId: school, _id: found.academicYearId }).select("name status startDate endDate").lean<FeeYear>()]);
  return accountDto(school, found, student, year!);
}

/** One receipt: who paid for which fees, how, the total in words, and a CANCELLED stamp on a cancelled one. */
export async function feeReceiptPdf(school: Types.ObjectId, paymentId: string): Promise<PdfFile> {
  return drawReceipt(school, await dtoOfReceipt(school, paymentId), paymentId);
}

async function drawReceipt(school: Types.ObjectId, dto: AccountDto, paymentId: string): Promise<PdfFile> {
  const logo = await logoOf(school);
  const payment = dto.payments.find((p) => p.id === paymentId)!;
  const parent = dto.student.guardians[0];
  const pdf = await pdfBuffer(`Fee receipt ${payment.number}`, (doc) => {
    letterhead(doc, schoolOf(dto, logo), "Fee receipt", `Receipt no. ${payment.number}`);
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
    ], 4);
    doc.moveDown(0.4);
    table(
      doc,
      [
        { label: "Fee", weight: 5 },
        { label: "Discount", weight: 2, align: "right" },
        { label: "Amount paid", weight: 2.5, align: "right" },
        { label: "Left on this fee", weight: 2.5, align: "right" },
      ],
      [
        ...payment.lines.map((l) => [l.fromAdvance ? `${l.name} (from advance)` : l.name, l.off ? rs(l.off) : "", rs(l.amount), rs(l.left)]),
        // A cheque puts its money on the fees when it is cleared; what is on no fee is kept as advance.
        ...(payment.status === "pending" ? [[`Goes on the fees when the ${waitingWords([payment.mode])} is cleared`, "", rs(payment.amount), ""]] : []),
        ...(payment.advance > 0 ? [["Kept as advance", "", rs(payment.advance), ""]] : []),
      ],
      ["Total received", "", rs(payment.amount), ""]
    );
    note(doc, rupeesInWords(payment.amount));
    if (payment.note) note(doc, `Note: ${payment.note}`, true);
    if (payment.cancelled) note(doc, `Cancelled on ${pdfDay(payment.cancelled.at)} by ${payment.cancelled.by}: ${payment.cancelled.reason}`, true);
    // Where the session stood right after THIS payment (owner, 2026-12-22): a later payment never changes this paper. The whole year's
    // account is the Fee bill, a paper of its own.
    const { after } = payment;
    doc.moveDown(0.4);
    note(doc, `After this payment (${dto.year.name})`);
    note(doc, `Total paid so far: ${rs(after.paid)}`);
    note(doc, `Still to pay: ${rs(after.due)}`);
    if (after.advance > 0) note(doc, `Advance with the school: ${rs(after.advance)}`, true);
    if (after.now > 0) note(doc, `Due now: ${rs(after.now)}`);
    if (after.next) note(doc, `Next payment: ${rs(after.next.amount)} by ${pdfDay(after.next.date)} (${after.next.names.join(", ")})`);
    // An earlier session's unpaid fee is still owed: it is said as it stands today.
    const others = dto.years.filter((y) => y.id !== dto.year.id && y.due > 0);
    if (!after.now && !after.next && others.length === 0) note(doc, "No further amount is due");
    for (const other of others) note(doc, `Also to pay for ${other.name}: ${rs(other.due)}`);
    const { cheques } = dto.coming;
    if (cheques.length) note(doc, `${startCapital(waitingWords(cheques.map((c) => c.mode), true))} not cleared yet (not counted as paid): ${cheques.map((c) => `${c.number} ${rs(c.amount)}`).join(", ")}`, true);
    signature(doc, "Parent's signature", "Accountant / authorised signatory");
    poweredBy(doc);
  });
  return { filename: fileName("Receipt", payment.number, dto.student), pdf };
}

/** The account that holds money given back, and that return. */
export async function dtoOfRefund(school: Types.ObjectId, refundId: string) {
  const found = await FeeAccount.findOne({ tenantId: school, "refunds._id": refundId }).lean<IFeeAccount>();
  const missing = () => ApiError.notFound("That return is not here", "FEE_REFUND_NOT_FOUND");
  if (!found) throw missing();
  const [student, year] = await Promise.all([studentOf(school, found.studentId.toString()), AcademicYear.findOne({ tenantId: school, _id: found.academicYearId }).select("name status startDate endDate").lean<FeeYear>()]);
  const dto = await accountDto(school, found, student, year!);
  const back = dto.refunds.find((r) => r.id === refundId);
  // An advance moved into a later year left nobody's hands: there is nothing to sign for.
  if (!back || back.moved) throw missing();
  return { dto, back };
}

/** Money given back to a family (caution money, an advance): its own numbered voucher, with a line for the receiver to sign. */
export async function refundVoucherPdf(school: Types.ObjectId, refundId: string): Promise<PdfFile> {
  const { dto, back } = await dtoOfRefund(school, refundId);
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
  return { filename: fileName("Refund", back.number, dto.student), pdf };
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
    if (waiting.length) note(doc, `${startCapital(waitingWords(waiting.map((p) => p.mode), true))} not cleared yet: ${waiting.map((p) => `${p.number} ${rs(p.amount)}`).join(", ")}`, true);
    if (dto.totals.advance > 0) note(doc, `Advance with the school: ${rs(dto.totals.advance)}`, true);
    if (dto.totals.dueNow > 0) note(doc, `To pay now: ${rs(dto.totals.dueNow)}`);
  });
  return { filename: fileName("Fee-bill", "", dto.student, dto.year.name), pdf };
}

/**
 * One paper for everything paid so far (2026-12-23, owner: "Total receipt"): each fee with its amount, what was paid on it and what is left; the
 * receipts; and what each receipt put on which fee with what was left on it. It asks nothing (the fee bill does): it says what was received.
 */
export async function feeTotalPdf(school: Types.ObjectId, studentId: string, yearId?: string): Promise<PdfFile> {
  const held = await accountOf(school, studentId, yearId, true);
  const dto = await accountDto(school, held.doc.toObject<IFeeAccount>(), held.student, held.year);
  const parent = dto.student.guardians[0];
  const valid = dto.payments.filter((p) => p.status === "valid");
  const pdf = await pdfBuffer(`Total receipt ${dto.student.name}`, (doc) => {
    letterhead(doc, schoolOf(dto), "Total receipt", dto.year.name);
    pairs(doc, [
      ["Student", dto.student.name],
      ["Admission no.", dto.student.admissionNumber],
      ["Class", dto.student.classLabel ?? ""],
      ["Parent", parent ? `${parent.name} (${parent.relation})` : ""],
      ["Date", pdfDay(dto.today)],
    ]);
    doc.moveDown(0.4);
    table(
      doc,
      [
        { label: "Fee", weight: 5 },
        { label: "Amount", weight: 2, align: "right" },
        { label: "Paid", weight: 2, align: "right" },
        { label: "Left", weight: 2, align: "right" },
      ],
      dto.lines.map((l) => [l.name, rs(l.net), rs(l.paid), rs(l.due)]),
      ["Total", rs(dto.totals.total), rs(dto.totals.paid), rs(dto.totals.due)]
    );
    note(doc, `Paid so far: ${rs(dto.totals.paid)}`);
    note(doc, `Still to pay: ${rs(dto.totals.due)}`);
    if (valid.length) {
      note(doc, "Receipts");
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
      note(doc, "What each receipt paid");
      table(
        doc,
        [
          { label: "Receipt", weight: 3 },
          { label: "Fee", weight: 4 },
          { label: "Paid", weight: 2, align: "right" },
          { label: "Left on the fee", weight: 2, align: "right" },
        ],
        valid.flatMap((p) => p.lines.map((l) => [p.number, l.fromAdvance ? `${l.name} (from advance)` : l.name, rs(l.amount), rs(l.left)]))
      );
    }
    const waiting = dto.payments.filter((p) => p.status === "pending");
    if (waiting.length) note(doc, `${startCapital(waitingWords(waiting.map((p) => p.mode), true))} not cleared yet: ${waiting.map((p) => `${p.number} ${rs(p.amount)}`).join(", ")}`, true);
    if (dto.totals.refunded > 0) note(doc, `Given back: ${rs(dto.totals.refunded)}`, true);
    if (dto.totals.advance > 0) note(doc, `Advance with the school: ${rs(dto.totals.advance)}`, true);
  });
  return { filename: fileName("Total-receipt", "", dto.student, dto.year.name), pdf };
}

/** What the receipt message says, read when it is about to go. */
export const receiptReader = (school: Types.ObjectId, paymentId: string) => async (): Promise<ReceiptMessage> => {
  const dto = await dtoOfReceipt(school, paymentId);
  const payment = dto.payments.find((p) => p.id === paymentId)!;
  const { due, now, next, cheques } = dto.coming;
  return {
    amount: payment.amount,
    number: payment.number,
    paidOn: payment.paidOn,
    paid: dto.totals.paid,
    session: dto.year.status === "active" ? null : dto.year.name,
    due,
    dueNow: now,
    next,
    pending: sumOf(cheques),
    pendingModes: cheques.map((c) => c.mode),
    // A wrong receipt cancelled while this was waiting (a slow upload, Meta busy) must not reach the parent as money received.
    stands: async () => !!(await FeeAccount.exists({ tenantId: school, payments: { $elemMatch: { _id: paymentId, cancelled: null } } })),
    file: () => drawReceipt(school, dto, paymentId),
  };
};

/**
 * The receipt on WhatsApp, sent the moment the school takes a payment or marks a cheque or draft cleared (docs/whatsapp.md). Returns at once; the
 * account is read and the PDF drawn behind the request, and only for a school that may send.
 */
export function sendReceiptOnWhatsApp(school: Types.ObjectId, studentId: string, paymentId: string): void {
  WhatsAppMessages.feeReceipt(school.toString(), studentId, receiptReader(school, paymentId));
}

/** Tells the parents of the student who paid, in their app: "Fee received for Asha: Rs. 5,000". Gives how many parents have a login to hear it. */
export async function tellParentsOfReceipt(school: Types.ObjectId, paymentId: string): Promise<number> {
  const dto = await dtoOfReceipt(school, paymentId);
  const payment = dto.payments.find((p) => p.id === paymentId)!;
  const parents = (await Audience.parentsOf(school.toString(), [dto.student.id])).get(dto.student.id) ?? [];
  if (parents.length === 0) return 0;
  await NotificationService.send(school.toString(), null, [
    {
      to: parents,
      kind: "fees.receipt",
      title: `Fee received for ${dto.student.name}: ${rs(payment.amount)}`,
      body: `Receipt ${payment.number}, ${pdfDay(payment.paidOn)}. ${dto.coming.due > 0 ? `Still to pay: ${rs(dto.coming.due)}.` : "Nothing is due."}`,
      link: `/my-children/${dto.student.id}`,
      childId: dto.student.id,
    },
  ]);
  return parents.length;
}
