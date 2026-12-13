import { letterhead, note, pairs, pdfBuffer, pdfDay, rs, table } from "../../../utils/pdf/pdfKit";
import { DocumentsService } from "../../documents/services/documents.service";
import { Types } from "mongoose";
import type { PdfFile } from "../../fees/services/feeInvoices.service";
import { dayBook, MODE_LABELS } from "./reports.service";

const TYPE_NAMES = { fee: "Fee", refund: "Refund", expense: "Expense", salary: "Salary", event: "Event" } as const;

/** The day book of a range as a PDF: every entry, what came in, what went out, and the cash in hand. */
export async function dayBookPdf(tenantId: string, from: string, to: string): Promise<PdfFile> {
  const [book, header] = await Promise.all([dayBook(tenantId, from, to), DocumentsService.header(new Types.ObjectId(tenantId))]);
  const pdf = await pdfBuffer("Day book", (doc) => {
    letterhead(doc, { name: header.name, address: header.address ?? "" }, "Day book", from === to ? pdfDay(from) : `${pdfDay(from)} to ${pdfDay(to)}`);
    pairs(doc, [
      ["Fees received", rs(book.totals.fees)],
      ["Event money", rs(book.totals.events)],
      ["Money given back", rs(book.totals.refunds)],
      ["Expenses", rs(book.totals.expenses)],
      ["Salary paid", rs(book.totals.salary)],
      ["Total in", rs(book.totals.in)],
      ["Total out", rs(book.totals.out)],
      ["Net", rs(book.totals.net)],
      ["Cash in hand", rs(book.cashInHand)],
    ], 2);
    doc.moveDown(0.4);
    table(
      doc,
      [
        { label: "Date", weight: 2.5 },
        { label: "Type", weight: 1.7 },
        { label: "Number", weight: 3.7 },
        { label: "Details", weight: 3.8 },
        { label: "Mode", weight: 2.2 },
        { label: "In", weight: 2.9, align: "right" },
        { label: "Out", weight: 2.9, align: "right" },
      ],
      book.entries.map((e) => [pdfDay(e.date), TYPE_NAMES[e.type], e.number, [e.title, e.detail].filter(Boolean).join(": "), MODE_LABELS[e.mode] ?? e.mode, e.in ? rs(e.in) : "", e.out ? rs(e.out) : ""]),
      ["Total", "", "", "", "", rs(book.totals.in), rs(book.totals.out)]
    );
    if (book.truncated) note(doc, `Only the first ${book.entries.length} of ${book.count} entries are shown. Choose fewer days.`, true);
  });
  return { filename: `Day-book-${from}${from === to ? "" : `-to-${to}`}.pdf`, pdf };
}
