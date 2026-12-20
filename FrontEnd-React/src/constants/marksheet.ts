import type { FieldSize, MarkBox, MarksheetLayout, MarksheetTemplateBody, MarksheetTextSize, StudentFieldKey, SummaryKey } from "../types";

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

export const MARKSHEET_LIMITS = { studentFields: 20, columns: 12, subjects: 40, parts: 6, summary: 16, signatures: 6 };

const field = (key: StudentFieldKey, size: FieldSize = "half", label = STUDENT_FIELD_LABELS[key]) => ({ key, label, size });
const column = (label: string, counts = 100) => ({ label, counts });
/** A subject whose lines all have the same boxes; with no parts, it is one line with no name. */
const subject = (name: string, cells: MarkBox[], ...parts: string[]) => ({ name, parts: (parts.length ? parts : [""]).map((part) => ({ name: part, cells: [...cells] })) });
const lines = (...keys: SummaryKey[]) => keys.map((key) => ({ key, label: SUMMARY_LABELS[key] }));
const base = { classIds: [] as string[], tableTitle: null, totalColumn: null, totalRow: null, percentageRow: null, summaryPairs: false };

const TERMS: MarkBox[] = [50, 100, 50, 100];
const TERM_GRADES: MarkBox[] = ["grade", "grade", "grade", "grade"];

/** The format a school begins with; everything in it can be changed. */
export const MARKSHEET_DEFAULT: MarksheetTemplateBody = {
  ...base,
  name: "Term wise",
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
  columns: [column("TERM - I", 20), column("MID - TERM", 20), column("TERM - II", 20), column("ANNUAL EXAM", 80)],
  subjects: [
    subject("English", TERMS, "Written", "Oral", "Rhymes"),
    subject("Hindi", TERMS, "Written", "Oral", "Rhymes"),
    subject("Math", TERMS, "Written", "Oral"),
    subject("EVS", TERMS, "Oral"),
    subject("PD", TERM_GRADES),
    subject("Drawing & SUPW", TERM_GRADES),
  ],
  totalRow: "Total",
  summaryPairs: true,
  summary: lines("total", "attendance", "percentage", "division", "rank", "result"),
};

/** To make one from nothing. */
export const MARKSHEET_BLANK: MarksheetTemplateBody = {
  ...base,
  name: "New template",
  studentFields: [field("name"), field("className"), field("rollNumber")],
  columns: [column("EXAM 1")],
  subjects: [subject("English", [100])],
  summary: lines("total", "percentage"),
};
