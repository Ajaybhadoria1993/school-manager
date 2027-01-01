import type { FieldSize, MarksheetDesign, MarksheetLayout, MarksheetTable, MarksheetTextSize, StudentFieldKey, SummaryKey } from "../types";

/** The designs of the same paper; choosing one brings its theme colour, which can then be changed. */
export const MARKSHEET_LAYOUTS: { value: MarksheetLayout; label: string; color: string }[] = [
  { value: "classic", label: "Classic", color: "#1e2a6e" },
  { value: "modern", label: "Modern", color: "#047857" },
  { value: "compact", label: "Compact", color: "#111827" },
  { value: "frame", label: "Royal", color: "#7a1f2b" },
  { value: "stripe", label: "Stripe", color: "#0a6c74" },
  { value: "cream", label: "Elegant", color: "#8a5a00" },
];

export const MARKSHEET_COLORS = ["#1e2a6e", "#047857", "#111827", "#7a1f2b", "#0a6c74", "#8a5a00", "#c62828", "#6d28d9"];

export const MARKSHEET_TEXT_SIZES: { value: MarksheetTextSize; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

export const FIELD_SIZE_LABELS: Record<FieldSize, string> = { full: "Full", half: "Half", small: "Short" };
export const NEXT_FIELD_SIZE: Record<FieldSize, FieldSize> = { full: "half", half: "small", small: "full" };

export const STUDENT_FIELD_LABELS: Record<StudentFieldKey, string> = {
  name: "Student Name",
  fatherName: "Father's Name",
  motherName: "Mother's Name",
  className: "Class",
  section: "Section",
  dateOfBirth: "Date of Birth",
  rollNumber: "Roll No.",
  admissionNumber: "Admission No.",
  formNumber: "Form No.",
  address: "Address",
  custom: "Own field",
};

export const SUMMARY_LABELS: Record<SummaryKey, string> = {
  total: "Total marks",
  percentage: "Percentage",
  grade: "Grade",
  division: "Division",
  rank: "Rank",
  attendance: "Attendance %",
  result: "Promoted to",
  remark: "Class teacher's remark",
  custom: "Own line",
};

export const MARKSHEET_LIMITS = { studentFields: 20, summary: 16, signatures: 6 };

const field = (key: StudentFieldKey, size: FieldSize = "half", label = STUDENT_FIELD_LABELS[key]) => ({ key, label, size });
const lines = (...keys: SummaryKey[]) => keys.map((key) => ({ key, label: SUMMARY_LABELS[key] }));

/** The design a school begins with; the same as the server's DEFAULT_DESIGN (backend documents/marksheet.constants.ts, whose test compares the two). */
export const MARKSHEET_DESIGN: MarksheetDesign = {
  studentFields: [
    field("name", "full"),
    field("fatherName"),
    field("motherName"),
    field("className", "small"),
    field("section", "small"),
    field("dateOfBirth", "small"),
    field("rollNumber", "small"),
    field("custom", "small", "Reg. No."),
  ],
  summary: lines("total", "attendance", "percentage", "division", "result"),
  tableTitle: null,
  totalColumn: null,
  totalRow: "Total",
  percentageRow: null,
  summaryPairs: true,
};

/** Made-up marks to see the design on, until a class has an exam timetable. */
export const SAMPLE_TABLE: MarksheetTable = {
  columns: [
    { label: "Half Yearly", counts: 100 },
    { label: "Annual", counts: 100 },
  ],
  subjects: ["English", "Hindi", "Mathematics", "Science", "Social Science"].map((name) => ({ name, parts: [{ name: "", cells: [100, 100] }] })),
};
