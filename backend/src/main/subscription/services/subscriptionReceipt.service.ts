import { Types } from "mongoose";
import { env } from "../../../config/env";
import { ApiError } from "../../../utils/ApiError";
import { letterhead, note, pairs, pdfBuffer, pdfDay, rs, rupeesInWords, stamp, table } from "../../../utils/pdf/pdfKit";
import { DocumentsService } from "../../documents/services/documents.service";
import type { PdfFile } from "../../fees/services/feeInvoices.service";
import { SubscriptionPayment, type ISubscriptionPayment } from "../models/SubscriptionPayment";
import { SubscriptionService } from "./subscription.service";

const PLAN = { monthly: "Monthly", yearly: "Yearly" } as const;

/** The rows of what was paid for: one for a plan or the add-on; for new students one for each yearly payment they were added to. */
function rowsOf(p: ISubscriptionPayment): string[][] {
  if (p.kind === "students" && p.extraFor?.length) {
    return p.extraFor.map((line) => [
      `New students for ${line.months} ${line.months === 1 ? "month" : "months"} (${pdfDay(line.from)} to ${pdfDay(line.to)})`,
      String(line.students),
      rs(line.rate),
      rs(Math.round(line.students * line.rate * line.months * 100) / 100),
    ]);
  }
  const what =
    p.kind === "addon"
      ? p.cycle === "monthly"
        ? "All-features add-on for one month"
        : "All-features add-on for the rest of the Basic plan"
      : p.tier === "basic"
        ? `Basic yearly plan${p.addon ? " with the all-features add-on" : ""}`
        : `${PLAN[p.cycle]} subscription${p.discountPercent ? ` (${p.discountPercent}% off)` : ""}`;
  return [[what, String(p.students), p.tier === "basic" && !p.addon && p.kind !== "addon" ? "-" : rs(p.rate), rs(p.base ?? p.amount)]];
}

/**
 * The receipt of the school's own subscription payment. It is a payment receipt, not a tax invoice (no GST number is set up). A payment of the
 * test step says so on the paper, so it can never pass for money taken.
 */
export async function subscriptionReceiptPdf(school: Types.ObjectId, id: string): Promise<PdfFile> {
  // One bill for all the mediums and branches: it is kept on the school's own record.
  const root = await SubscriptionService.rootOf(school.toString());
  const p = await SubscriptionPayment.findOne({ tenantId: root, _id: id, status: "paid" }).lean();
  if (!p) throw ApiError.notFound("That payment is not here", "SUBSCRIPTION_PAYMENT_NOT_FOUND");
  const header = await DocumentsService.header(new Types.ObjectId(root));
  const test = p.gateway === "test";
  const pdf = await pdfBuffer(`Subscription receipt ${p.number}`, (doc) => {
    letterhead(doc, { name: "EduCentrex", address: `School ERP subscription · ${env.contactEmail}` }, "Payment receipt", `Receipt no. ${p.number}`);
    if (test) stamp(doc, "TEST PAYMENT");
    pairs(doc, [
      ["Received from", header.name],
      ["Address", header.address ?? ""],
      ["Paid on", pdfDay(p.paidAt)],
      ["Payment", test ? "Test payment" : (p.gatewayPaymentId ?? "Online")],
      ["Plan", p.kind === "students" ? "New students on the yearly plan" : p.kind === "addon" ? "All-features add-on" : p.tier === "basic" ? `Basic yearly${p.addon ? " with all features" : ""}` : PLAN[p.cycle]],
      ["Covers", p.from && p.to ? `${pdfDay(p.from)} to ${pdfDay(p.to)}` : ""],
    ]);
    doc.moveDown(0.4);
    table(
      doc,
      [
        { label: "For", weight: 4 },
        { label: "Students", weight: 1.5, align: "right" },
        { label: "Per student a month", weight: 2.5, align: "right" },
        { label: "Amount", weight: 2, align: "right" },
      ],
      [...rowsOf(p), ...(p.gst ? [[`GST ${p.gstPercent ?? 0}%`, "", "", rs(p.gst)]] : [])],
      ["Total", "", "", rs(p.amount)]
    );
    note(doc, rupeesInWords(p.amount));
    if (test) note(doc, "This was a test payment: no money was taken.");
    note(doc, "Made by the computer; no signature is needed.", true);
  });
  return { filename: `Subscription-${p.number}.pdf`, pdf };
}
