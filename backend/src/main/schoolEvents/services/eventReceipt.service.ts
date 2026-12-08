import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { letterhead, note, pairs, pdfBuffer, pdfDay, rs, rupeesInWords, signature, stamp } from "../../../utils/pdf/pdfKit";
import { DocumentsService } from "../../documents/services/documents.service";
import type { PdfFile } from "../../fees/services/feeInvoices.service";
import { classLabels } from "../../fees/services/accountView";
import { MODE_NAMES } from "../constants";
import { EventReceipt, type IEventReceipt } from "../models/EventReceipt";
import { Student } from "../../students/models/Student";

const safe = (text: string) => text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The receipt of money given for an event: for which event, from which child, how, in figures and words. Not a fee receipt. */
export async function eventReceiptPdf(school: Types.ObjectId, id: string): Promise<PdfFile> {
  const r = await EventReceipt.findOne({ tenantId: school, _id: id }).lean<IEventReceipt>();
  if (!r) throw ApiError.notFound("That receipt is not here", "RECEIPT_NOT_FOUND");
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
