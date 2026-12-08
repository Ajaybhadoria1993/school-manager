import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { letterhead, note, pairs, pdfBuffer, pdfDay, rs, rupeesInWords, signature, stamp } from "../../../utils/pdf/pdfKit";
import { DocumentsService } from "../../documents/services/documents.service";
import type { PdfFile } from "../../fees/services/feeInvoices.service";
import { MODE_NAMES } from "../constants";
import { Expense, type IExpense } from "../models/Expense";
import { Vendor, type IVendor } from "../models/Vendor";

const safe = (text: string) => text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The payment voucher of one expense: what was paid, to whom, how, in figures and words, with a line to sign. */
export async function expenseVoucherPdf(school: Types.ObjectId, id: string): Promise<PdfFile> {
  const e = await Expense.findOne({ tenantId: school, _id: id }).lean<IExpense>();
  if (!e) throw ApiError.notFound("That expense is not here", "EXPENSE_NOT_FOUND");
  const [header, vendor] = await Promise.all([DocumentsService.header(school), e.vendorId ? Vendor.findOne({ tenantId: school, _id: e.vendorId }).lean<IVendor>() : null]);
  const pdf = await pdfBuffer(`Payment voucher ${e.number}`, (doc) => {
    letterhead(doc, { name: header.name, address: [header.address, header.phone ? `Phone ${header.phone}` : ""].filter(Boolean).join("  |  ") }, "Payment voucher", `Voucher no. ${e.number}`);
    if (e.cancelled) stamp(doc, "CANCELLED");
    pairs(doc, [
      ["Date", pdfDay(e.date)],
      ["Paid to", e.vendorName ?? "-"],
      ["For", e.head],
      ["Mobile", vendor?.mobile ?? ""],
      ["Details", e.title],
      ["GST no.", vendor?.gstin ?? ""],
      ["Paid by", MODE_NAMES[e.mode] + (e.reference ? `  ${e.reference}` : "")],
      ["Bill no.", e.billNumber ?? ""],
    ]);
    doc.moveDown(0.6);
    note(doc, `Amount: ${rs(e.amount)}`);
    note(doc, rupeesInWords(e.amount));
    if (e.note) note(doc, `Note: ${e.note}`, true);
    if (e.cancelled) note(doc, `Cancelled on ${pdfDay(e.cancelled.at)} by ${e.cancelled.by.name}: ${e.cancelled.reason}`, true);
    note(doc, `Made by ${e.createdBy.name}`, true);
    signature(doc, "Receiver's signature", "Accountant / authorised signatory");
  });
  return { filename: `Voucher-${safe(e.number)}.pdf`, pdf };
}
