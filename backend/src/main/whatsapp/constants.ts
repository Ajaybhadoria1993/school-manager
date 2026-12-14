/** The UTILITY templates approved on Meta for EduCentrex (docs/whatsapp.md). The words live there; only the values are sent. */
export const WHATSAPP_TEMPLATES = {
  feeDue: "fee_due_reminder",
  feeReceipt: "fee_receipt",
  staffAttendance: "staff_attendance_report",
} as const;

/** The daily staff attendance report: minutes after midnight in India. It may be set from 7 in the morning to 9 at night. */
export const DEFAULT_REPORT_TIME = 11 * 60;
export const FIRST_REPORT_TIME = 7 * 60;
export const LAST_REPORT_TIME = 21 * 60;
