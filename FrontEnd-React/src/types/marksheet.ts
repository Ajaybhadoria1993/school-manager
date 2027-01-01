/** The marksheet (backend/src/main/documents; docs/exams.md): one design for the school. Its exams and subjects are the exam timetable's, class by class (2027-01-01). */

export type MarksheetLayout = "classic" | "modern" | "compact" | "frame" | "stripe" | "cream";
export type MarksheetTextSize = "small" | "medium" | "large";
export type StudentFieldKey = "name" | "fatherName" | "motherName" | "className" | "section" | "dateOfBirth" | "rollNumber" | "admissionNumber" | "formNumber" | "address" | "custom";
export type SummaryKey = "total" | "percentage" | "grade" | "division" | "rank" | "attendance" | "result" | "remark" | "custom";
/** A whole line, half of one, or only as wide as it needs. */
export type FieldSize = "full" | "half" | "small";
export type FieldStyle = "lines" | "boxes";

/** One box: the marks a line is out of in one exam, a grade, or nothing (the exam does not have it). */
export type MarkBox = number | "grade" | null;

export interface MarksheetColumn {
  label: string;
  /** The per cent of this column that goes into the final total. */
  counts: number;
}

/** A subject is one line or several ("Written", "Oral"); `cells` has a box for every column. */
export interface MarksheetSubject {
  name: string;
  parts: { name: string; cells: MarkBox[] }[];
}

/** The marks table of a class, as its exam timetable makes it. */
export interface MarksheetTable {
  columns: MarksheetColumn[];
  subjects: MarksheetSubject[];
}

/** What the school chooses around the marks. */
export interface MarksheetDesign {
  studentFields: { key: StudentFieldKey; label: string; size: FieldSize }[];
  /** The lines under the marks, in order. */
  summary: { key: SummaryKey; label: string }[];
  /** A line over the marks table. This and the three below: null when the sheet does not have it. */
  tableTitle: string | null;
  /** The column that adds each line's exams up. */
  totalColumn: string | null;
  totalRow: string | null;
  percentageRow: string | null;
  /** The bottom lines two to a row. */
  summaryPairs: boolean;
}

export type MarksheetFormat = MarksheetDesign & MarksheetTable;

/** The look, the heading, the header and the footer. A header line left null shows the school's own. */
export interface MarksheetLetterhead {
  layout: MarksheetLayout;
  color: string;
  textSize: MarksheetTextSize;
  title: string;
  /** null: the heading is in the sheet's own colour. */
  titleColor: string | null;
  showSession: boolean;
  fieldStyle: FieldStyle;
  signaturesInTable: boolean;
  watermarkLogo: boolean;
  watermarkName: boolean;
  name: string | null;
  topLine: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  showLogo: boolean;
  signatures: string[];
  footerNote: string | null;
}

export interface MarksheetSchool {
  name: string;
  address: string | null;
  email: string | null;
  phone: string | null;
  topLine: string | null;
  logoUrl: string;
  /** The running year, "2026-2027". */
  session: string | null;
}

export interface MarksheetPage {
  school: MarksheetSchool;
  letterhead: MarksheetLetterhead;
  /** The second logo (the board's) as a data address. */
  boardLogo: string | null;
  design: MarksheetDesign;
  /** The classes that have an exam timetable, each with its own table. */
  classes: ({ id: string; name: string } & MarksheetTable)[];
}

/** One line of a marks table: what is printed under each exam, and in the total column. */
export interface MarksheetLine {
  label: string;
  cells: string[];
  total: string;
}

/** A child's marks as printed: the server works them out (GET /exams/marksheets), the preview makes up its own. */
export interface ChildSheet {
  columns: { label: string; max: number | null }[];
  rowMax: number | null;
  lines: MarksheetLine[];
  graded: MarksheetLine[];
  totalRow: (string | number)[];
  percentages: string[];
  grandTotal: string | number;
  grandPercentage: string;
  /** Columns that count the same per cent, added together first. */
  groups: { counts: number; labels: string[]; outOf: number; got: string | number; countedOutOf: number; countedGot: string | number }[];
  total: string | number;
  outOf: number;
}

export interface MarksheetChild {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  fields: { label: string; value: string; size: FieldSize }[];
  sheet: ChildSheet;
  summary: { label: string; value: string }[];
}

/** Every child of a class (section) on the school's marksheet, for the class teacher and the school. */
export interface ClassMarksheets {
  label: string;
  school: MarksheetSchool;
  letterhead: MarksheetLetterhead;
  boardLogo: string | null;
  template: MarksheetFormat;
  /** Exams with marks that found no room: a sheet has 12 at most. */
  unplaced?: string[];
  students: MarksheetChild[];
}
