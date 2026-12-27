import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { letterhead, note, pairs, pdfBuffer, pdfDay, rs, rupeesInWords, signature, stamp } from "../../../utils/pdf/pdfKit";
import { DocumentsService } from "../../documents/services/documents.service";
import type { PdfFile } from "../../fees/services/feeInvoices.service";
import { classLabels } from "../../fees/services/accountView";
import { MODE_NAMES } from "../constants";
import { EventReceipt, type IEventReceipt } from "../models/EventReceipt";
import { Student } from "../../students/models/Student";
import { amountText, longDay, WhatsAppMessages } from "../../whatsapp/services/whatsappMessages";

const safe = (text: string) => text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

const NOT_FOUND = () => ApiError.notFound("That receipt is not here", "RECEIPT_NOT_FOUND");

/** The receipt on WhatsApp, asked for with a button: gives the number it went to, or says why it did not go. */
export async function sendEventReceipt(school: Types.ObjectId, id: string): Promise<{ mobile: string }> {
  const r = await EventReceipt.findOne({ tenantId: school, _id: id }).select("studentId number eventTitle amount paidOn cancelled").lean<IEventReceipt>();
  if (!r) throw NOT_FOUND();
  if (r.cancelled) throw ApiError.conflict("This receipt is cancelled, so it is not sent to the parent.", "RECEIPT_CANCELLED");
  return WhatsAppMessages.paperNow(school.toString(), `event-receipt|${id}`, {
    studentId: r.studentId.toString(),
    paper: `Event receipt ${r.number}`,
    details: `Rs ${amountText(r.amount)} for ${r.eventTitle}, paid on ${longDay(r.paidOn)}`,
    file: () => eventReceiptPdf(school, id),
  });
}

/** The receipt of money given for an event: for which event, from which child, how, in figures and words. Not a fee receipt. */
export async function eventReceiptPdf(school: Types.ObjectId, id: string): Promise<PdfFile> {
  const r = await EventReceipt.findOne({ tenantId: school, _id: id }).lean<IEventReceipt>();
  if (!r) throw NOT_FOUND();
  const [header, student, labels] = await Promise.all([
    DocumentsService.header(school),
    Student.findOne({ tenantId: school, _id: r.studentId }).select("admissionNumber").lean(),
    classLabels(school, r.academicYearId, [r.studentId]),
  ]);
  const pdf = await pdfBuffer(`Event receipt ${r.number}`, (doc) => {
    letterhead(doc, { name: header.name, address: [header.address, header.phone ? `Phone ${header.phone}` : ""].filter(Boolean).join("  |  ") }, "Event receipt", `Receipt no. ${r.number}`);
    if (r.cancelled) stamp(doc, "CANCELLED");
    pairs(doc, [
      ["Date", pdfDay(r.paidOn)],
      ["Event", r.eventTitle],
      ["Received from", r.studentName],
      ["Class", labels.get(r.studentId.toString()) ?? ""],
      ["Admission no.", student?.admissionNumber ?? ""],
      ["Paid by", MODE_NAMES[r.mode] + (r.reference ? `  ${r.reference}` : "")],
    ]);
    doc.moveDown(0.6);
    note(doc, `Amount: ${rs(r.amount)}`);
    note(doc, rupeesInWords(r.amount));
    if (r.note) note(doc, `Note: ${r.note}`, true);
    if (r.cancelled) note(doc, `Cancelled on ${pdfDay(r.cancelled.at)} by ${r.cancelled.by.name}: ${r.cancelled.reason}`, true);
    note(doc, "This money is for the event only; it is not part of the school fees.", true);
    signature(doc, "Parent's signature", `Received by ${r.receivedBy.name}`);
  });
  return { filename: `Event-receipt-${safe(r.number)}.pdf`, pdf };
}
