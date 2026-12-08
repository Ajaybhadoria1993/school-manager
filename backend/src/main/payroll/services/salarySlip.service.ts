import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { letterhead, note, pairs, pdfBuffer, pdfDay, rs, rupeesInWords, signature, table } from "../../../utils/pdf/pdfKit";
import { DocumentsService } from "../../documents/services/documents.service";
import type { PdfFile } from "../../fees/services/feeInvoices.service";
import { PAY_MODE_NAMES } from "../constants";
import { Payslip, type IPayslip } from "../models/Payslip";
import { monthName } from "./payroll.service";

const safe = (text: string) => text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A person's own paid slip: used to let them download it without a permission. */
export async function slipBelongsTo(school: Types.ObjectId, id: string, userId: string): Promise<boolean> {
  return !!(await Payslip.exists({ tenantId: school, _id: id, userId: new Types.ObjectId(userId), status: "paid" }));
}

/** The salary slip of one person for one month: what they earned, what was taken off, the net pay in words, and how it was paid. */
export async function salarySlipPdf(school: Types.ObjectId, id: string): Promise<PdfFile> {
  const p = await Payslip.findOne({ tenantId: school, _id: id }).lean<IPayslip>();
  if (!p) throw ApiError.notFound("That salary slip is not here", "PAYSLIP_NOT_FOUND");
  const header = await DocumentsService.header(school);
  const earnings: [string, number][] = [["Basic pay", p.basic], ...p.allowances.map((a): [string, number] => [a.name, a.amount])];
  const takings: [string, number][] = [
    ...(p.lossOfPay ? ([[`Loss of pay (${p.unpaidDays} day${p.unpaidDays === 1 ? "" : "s"})`, p.lossOfPay]] as [string, number][]) : []),
    ...p.deductions.map((d): [string, number] => [d.name, d.amount]),
    ...p.adjustments.filter((a) => a.amount < 0).map((a): [string, number] => [a.name, -a.amount]),
  ];
  const bonuses: [string, number][] = p.adjustments.filter((a) => a.amount > 0).map((a): [string, number] => [a.name, a.amount]);
  const left = [...earnings, ...bonuses];
  const rows = Math.max(left.length, takings.length);
  const sum = (list: [string, number][]) => list.reduce((s, [, a]) => s + Math.round(a * 100), 0) / 100;
  const pdf = await pdfBuffer(`Salary slip ${p.number}`, (doc) => {
    letterhead(doc, { name: header.name, address: [header.address, header.phone ? `Phone ${header.phone}` : ""].filter(Boolean).join("  |  ") }, `Salary slip: ${monthName(p.month)}`, `Slip no. ${p.number}`);
    pairs(doc, [
      ["Name", p.name],
      ["Post", p.post],
      ["Employee code", p.employeeCode ?? ""],
      ["Days in the month", String(p.daysInMonth)],
      ["Present", String(p.presentDays)],
      ["Absent", String(p.absentDays)],
      ["Leave", String(p.leaveDays)],
      ["Days not paid", String(p.unpaidDays)],
    ], 2);
    doc.moveDown(0.4);
    table(
      doc,
      [
        { label: "Earnings", weight: 4 },
        { label: "Amount", weight: 2, align: "right" },
        { label: "Deductions", weight: 4 },
        { label: "Amount", weight: 2, align: "right" },
      ],
      Array.from({ length: rows }, (_, i) => [left[i]?.[0] ?? "", left[i] ? rs(left[i][1]) : "", takings[i]?.[0] ?? "", takings[i] ? rs(takings[i][1]) : ""]),
      ["Total earnings", rs(sum(left)), "Total deductions", rs(sum(takings))]
    );
    note(doc, `Net pay: ${rs(p.net)}`);
    note(doc, rupeesInWords(p.net));
    if (p.paid) note(doc, `Paid on ${pdfDay(p.paid.on)} by ${PAY_MODE_NAMES[p.paid.mode]}${p.paid.reference ? ` (${p.paid.reference})` : ""}`, true);
    else note(doc, "Not paid yet", true);
    if (p.note) note(doc, `Note: ${p.note}`, true);
    signature(doc, "Employee's signature", "Accountant / authorised signatory");
  });
  return { filename: `Salary-slip-${p.month}-${safe(p.name)}.pdf`, pdf };
}
