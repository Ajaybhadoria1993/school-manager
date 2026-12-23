import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { salarySlipPdf, slipBelongsTo } from "../../payroll/services/salarySlip.service";
import { feeBillPdf, feeReceiptPdf, feeTotalPdf, refundVoucherPdf, type PdfFile } from "../../fees/services/feeInvoices.service";
import { subscriptionReceiptPdf } from "../../subscription/services/subscriptionReceipt.service";
import { expenseVoucherPdf } from "../../expenses/services/expenseVoucher.service";
import { eventReceiptPdf } from "../../schoolEvents/services/eventReceipt.service";
import type { PaperKind } from "../constants";

/**
 * Every paper the school can hand out, by kind: who may make it (the school's permissions: any one of them) and how it is drawn. Each kind
 * is added with its module (salary slip with Payroll, expense voucher with Expenses). A paper is always read for ONE school.
 */
export interface PaperMaker {
  /** The permissions that let a person of the school ask for it (the school admin and the principal always may). */
  allowed: readonly string[];
  make: (school: Types.ObjectId, id: string, sub?: string) => Promise<PdfFile>;
  /** A person who may have this one paper without the permission (their own salary slip). */
  owns?: (school: Types.ObjectId, id: string, userId: string) => Promise<boolean>;
  /** The school's own money (its subscription): its administrator only, no permission gives it. */
  adminOnly?: boolean;
}

export const PAPERS: Partial<Record<PaperKind, PaperMaker>> = {
  "fee-receipt": { allowed: ["fees.collect", "fees.manage"], make: (school, id) => feeReceiptPdf(school, id) },
  "refund-voucher": { allowed: ["fees.collect", "fees.manage"], make: (school, id) => refundVoucherPdf(school, id) },
  "subscription-receipt": { allowed: [], adminOnly: true, make: (school, id) => subscriptionReceiptPdf(school, id) },
  "salary-slip": { allowed: ["payroll.view", "payroll.manage"], make: (school, id) => salarySlipPdf(school, id), owns: slipBelongsTo },
  "expense-voucher": { allowed: ["expenses.view", "expenses.manage"], make: (school, id) => expenseVoucherPdf(school, id) },
  "fee-bill": { allowed: ["fees.collect", "fees.manage"], make: (school, id, sub) => feeBillPdf(school, id, sub) },
  "fee-total": { allowed: ["fees.collect", "fees.manage"], make: (school, id, sub) => feeTotalPdf(school, id, sub) },
  "event-receipt": { allowed: ["events.view", "events.collect", "events.manage"], make: (school, id) => eventReceiptPdf(school, id) },
};

export function makerOf(kind: string): PaperMaker {
  const maker = PAPERS[kind as PaperKind];
  if (!maker) throw ApiError.notFound("There is no such paper", "PAPER_NOT_FOUND");
  return maker;
}
