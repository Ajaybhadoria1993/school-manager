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

export const MARKSHEET_LIMITS = { studentFields: 20, columns: 12, summary: 16, signatures: 6 } as const;

export const DEFAULT_LETTERHEAD = { layout: "classic" as const, color: "#1e2a6e", textSize: "medium" as const, title: "STUDENT PROGRESS REPORT CARD", titleColor: null, showSession: false, fieldStyle: "lines" as const, signaturesInTable: false, watermarkLogo: false, watermarkName: false, name: null, topLine: null, address: null, email: null, phone: null, showLogo: true, signatures: ["Principal Signature", "Class Teacher Signature"], footerNote: null };

/**
 * What a school's marksheet says besides its marks, until the school changes it (the Marksheet design page). The same as `MARKSHEET_DESIGN` of the web app
 * (FrontEnd-React/src/constants/marksheet.ts); `marksheetDefault.test.ts` fails when the two differ.
 */
export const DEFAULT_DESIGN = {
  studentFields: [
    { key: "name", label: "Student Name", size: "full" },
    { key: "fatherName", label: "Father's Name", size: "half" },
    { key: "motherName", label: "Mother's Name", size: "half" },
    { key: "className", label: "Class", size: "small" },
    { key: "section", label: "Section", size: "small" },
    { key: "dateOfBirth", label: "Date of Birth", size: "small" },
    { key: "rollNumber", label: "Roll No.", size: "small" },
    { key: "custom", label: "Reg. No.", size: "small" },
  ] as { key: (typeof MARKSHEET_FIELD_KEYS)[number]; label: string; size: (typeof MARKSHEET_FIELD_SIZES)[number] }[],
  summary: [
    { key: "total", label: "Total marks" },
    { key: "attendance", label: "Attendance %" },
    { key: "percentage", label: "Percentage" },
    { key: "division", label: "Division" },
    { key: "result", label: "Promoted to" },
  ] as { key: (typeof MARKSHEET_SUMMARY_KEYS)[number]; label: string }[],
  tableTitle: null as string | null,
  totalColumn: null as string | null,
  totalRow: "Total" as string | null,
  percentageRow: null as string | null,
  summaryPairs: true,
};

