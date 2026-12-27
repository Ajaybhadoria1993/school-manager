/**
 * The UTILITY templates approved on Meta for EduCentrex (docs/whatsapp.md). The words live there; only the values are sent. The `...Banner` ones
 * (and `feeReceiptPdfNew`) are the newer, friendlier design, with the same values; the older ones go when Meta cannot use those.
 */
export const WHATSAPP_TEMPLATES = {
  feeDueNamedBanner: "fee_due_instalment_banner",
  feeReceiptPdfNew: "fee_receipt_pdf_new",
  feeReceiptBanner: "fee_receipt_banner",
  staffAttendanceBanner: "staff_attendance_banner",
  feeDue: "fee_due_reminder",
  /** With the receipt's PDF; `feeReceipt` (words only) goes when Meta refuses this one. */
  feeReceiptPdf: "fee_receipt_pdf",
  feeReceipt: "fee_receipt",
  /** Names the fee asked for; `feeDue` goes when Meta refuses this one. */
  feeDueNamed: "fee_due_instalment",
  staffAttendance: "staff_attendance_report",
  /** Any other paper for a parent, as a PDF (fee bill, total receipt, money given back, event receipt). */
  document: "school_document_pdf",
  /** Thanks a family for its admission inquiry (a button); `inquiryReceived` (words only) goes when there is no banner. */
  inquiryReceivedBanner: "admission_inquiry_banner",
  inquiryReceived: "admission_inquiry",
  /** The same for someone who came about anything else (a job, a meeting); `visitNoted` (words only) goes when there is no banner. */
  visitNotedBanner: "school_visit_banner",
  visitNoted: "school_visit",
  /** A child was admitted; `admissionConfirmed` (words only) goes when there is no banner. */
  admissionConfirmedBanner: "admission_confirmed_banner",
  admissionConfirmed: "admission_confirmed",
} as const;

/** The daily staff attendance report: minutes after midnight in India. It may be set from 7 in the morning to 9 at night. */
export const DEFAULT_REPORT_TIME = 11 * 60;
export const FIRST_REPORT_TIME = 7 * 60;
export const LAST_REPORT_TIME = 21 * 60;
