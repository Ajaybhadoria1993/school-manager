/**
 * The accountant's desk (docs/accounts.md): the school's money other than the fees' own screens: the papers it hands out (fee receipt, fee bill,
 * salary slip, expense voucher), expenses and vendors, salary, the day book and the reports.
 */

/** How long a link to a paper works: a parent or a teacher may open it for a month. */
export const SHARE_DAYS = 30;

/** The papers that can be downloaded and sent as a link. */
export const PAPER_KINDS = ["fee-receipt", "fee-bill", "salary-slip", "expense-voucher", "event-receipt"] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];
