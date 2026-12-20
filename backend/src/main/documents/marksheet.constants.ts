/** The looks a marksheet can have (the web draws them: components/marksheet). */
export const MARKSHEET_LAYOUTS = ["classic", "modern", "compact", "frame", "stripe", "cream"] as const;
export const MARKSHEET_TEXT_SIZES = ["small", "medium", "large"] as const;
/** The child's lines the app can fill by itself; "custom" is a line of the school's own, left to be written. */
/** How wide a student field is on the sheet: a whole line, half of one, or only as wide as it needs. */
export const MARKSHEET_FIELD_SIZES = ["full", "half", "small"] as const;
/** The student's details on dotted lines, or each in a ruled box. */
export const MARKSHEET_FIELD_STYLES = ["lines", "boxes"] as const;
export const MARKSHEET_FIELD_KEYS = ["name", "fatherName", "motherName", "className", "section", "dateOfBirth", "rollNumber", "admissionNumber", "formNumber", "address", "custom"] as const;
export const MARKSHEET_SUMMARY_KEYS = ["total", "percentage", "grade", "division", "rank", "attendance", "result", "remark", "custom"] as const;

export const MARKSHEET_LIMITS = { templates: 30, classes: 200, studentFields: 20, columns: 12, subjects: 40, parts: 6, summary: 16, signatures: 6 } as const;

export const DEFAULT_LETTERHEAD = { layout: "classic" as const, color: "#1e2a6e", textSize: "medium" as const, title: "STUDENT PROGRESS REPORT CARD", titleColor: null, showSession: false, fieldStyle: "lines" as const, signaturesInTable: false, watermarkLogo: false, watermarkName: false, name: null, topLine: null, address: null, email: null, phone: null, showLogo: true, signatures: ["Principal Signature", "Class Teacher Signature"], footerNote: null };
