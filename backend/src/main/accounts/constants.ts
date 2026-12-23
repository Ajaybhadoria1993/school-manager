/**
 * The accountant's desk (docs/accounts.md): the school's money other than the fees' own screens: the papers it hands out (fee receipt, fee bill,
 * salary slip, expense voucher), expenses and vendors, salary, the day book and the reports.
 */

/** How long a link to a paper works: a parent or a teacher may open it for a month. */
export const SHARE_DAYS = 30;

/** The papers that can be downloaded and sent as a link. */
export const PAPER_KINDS = ["fee-receipt", "fee-bill", "fee-total", "refund-voucher", "salary-slip", "expense-voucher", "event-receipt", "subscription-receipt"] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];

/** What a link may open: a paper, the day book of some days, or the resume of a person who came (2026-12-12: the phone app saves no files itself, so it opens them by a link). */
export const LINK_KINDS = [...PAPER_KINDS, "day-book", "inquiry-resume"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
/** The day book and a resume are the school's own, opened by whoever asked for them and sent to nobody: their link works for one day only. */
export const OWN_LINK_DAYS = 1;
