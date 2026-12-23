/** Marksheet templates (backend/src/main/documents, 2026-12-20): one header and footer for the school, a format for each group of classes. */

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
  /** The school's exam whose marks go in this column (by name, so it holds every year); left out: the exam named as the column is. */
  exam?: string | null;
}

/** A subject is one line or several ("Written", "Oral"); `cells` has a box for every column. */
export interface MarksheetSubject {
  name: string;
  parts: { name: string; cells: MarkBox[] }[];
}

export interface MarksheetTemplateBody {
  name: string;
  classIds: string[];
  studentFields: { key: StudentFieldKey; label: string; size: FieldSize }[];
  columns: MarksheetColumn[];
  subjects: MarksheetSubject[];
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

export interface MarksheetTemplate extends MarksheetTemplateBody {
  id: string;
}

/** What every template shares: the look, the heading, the header and the footer. A header line left null shows the school's own. */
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
  templates: MarksheetTemplate[];
  classes: { id: string; name: string; subjects: string[] }[];
  subjects: string[];
  /** This year's exams, for each column's choice. */
  exams?: string[];
  /** Their papers. */
  timetable?: TimetableExam[];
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
  rollNumber: number | null;
  fields: { label: string; value: string; size: FieldSize }[];
  sheet: ChildSheet;
  summary: { label: string; value: string }[];
}

/** Every child of a class (section) on the school's template, for the class teacher and the school. */
export interface ClassMarksheets {
  label: string;
  school: MarksheetSchool;
  letterhead: MarksheetLetterhead;
  boardLogo: string | null;
  template: MarksheetTemplate;
  /** Subjects with a paper that the template has no line for: their marks are on no sheet. */
  missing: string[];
  /** Exams with marks in this class that no column of the template takes. */
  unplaced?: string[];
  students: MarksheetChild[];
}

/** This year's exam timetable, to fill a template from: each exam's papers, one per class and subject. */
export interface TimetableExam {
  name: string;
  /** A half-yearly, annual, quarterly or pre-board exam: on a report card unless the school unticks it. */
  full: boolean;
  papers: { classId: string; subject: string; maxMarks: number | null; /** The lines the paper is split into (none: one box). */ parts?: { name: string; max: number | null }[] }[];
}
